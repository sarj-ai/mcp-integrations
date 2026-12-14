import {
  Client,
  StreamableHTTPClientTransport,
  type CallToolResult,
  type FetchLike,
} from "@modelcontextprotocol/client";
import { tool, type Tool, type ToolExecutionOptions } from "ai";
import { z } from "zod";

import { normalizeError, SarjToolsError } from "./errors.js";
import { sarjInputSchemas, type SarjReadToolName } from "./schemas.js";

export { SarjToolsError, type SarjToolsErrorCode } from "./errors.js";
export {
  SARJ_READ_TOOL_NAMES,
  sarjInputSchemas,
  type SarjReadToolName,
  type ListCallsInput,
  type GetCallInput,
  type GetCallTranscriptInput,
  type GetCallAnalysisInput,
} from "./schemas.js";
export type SarjToolResult = CallToolResult;
export type JsonObject = Record<string, unknown>;

export type SarjReadTool<Input> = Tool<Input, SarjToolResult, JsonObject> & {
  execute: (
    input: Input,
    options: ToolExecutionOptions<JsonObject>,
  ) => Promise<SarjToolResult>;
};

export type SarjReadTools = {
  readonly [Name in SarjReadToolName]: SarjReadTool<
    z.input<(typeof sarjInputSchemas)[Name]>
  >;
};

export interface SarjTools {
  readonly tools: SarjReadTools;

  close: () => Promise<void>;
}

export const SARJ_MCP_ENDPOINT = "https://platform-api.sarj.ai/api/v1/mcp";
const PACKAGE_VERSION = "0.1.0";

type Credential =
  | { apiKey: string; accessToken?: never }
  | { accessToken: string; apiKey?: never };

export type SarjToolsOptions = Credential & {
  endpoint?: string | URL;

  timeoutMs?: number;

  signal?: AbortSignal;

  fetch?: FetchLike;
};

export async function createSarjTools(
  options: SarjToolsOptions,
): Promise<SarjTools> {
  const { token, endpoint, timeoutMs } = configuration(options);
  const lifetime = new AbortController();
  const fetchImpl = options.fetch ?? globalThis.fetch;
  const boundedFetch: FetchLike = async (input, init) =>
    fetchImpl(input, {
      ...init,
      signal: AbortSignal.any([
        lifetime.signal,
        AbortSignal.timeout(timeoutMs),
        ...(init?.signal ? [init.signal] : []),
      ]),
      redirect: "error",
      cache: "no-store",
    });
  const transport = new StreamableHTTPClientTransport(endpoint, {
    authProvider: {
      // eslint-disable-next-line typescript/require-await -- The MCP authentication contract requires a Promise for this stored token.
      token: async () => token,
    },
    fetch: boundedFetch,

    requestInit: { redirect: "error", cache: "no-store" },
    redirectPolicy: "same-origin",
  });
  const client = new Client({
    name: "@sarj-ai/ai-sdk-tools",
    version: PACKAGE_VERSION,
  });
  try {
    await client.connect(transport, {
      timeout: timeoutMs,
      maxTotalTimeout: timeoutMs,
      ...(options.signal !== undefined && { signal: options.signal }),
    });
  } catch (error) {
    lifetime.abort();
    const cleanup = await Promise.allSettled([client.close()]);
    const result = cleanup[0];
    if (result.status === "rejected") throw normalizeError(result.reason);
    if (options.signal?.aborted) throw new SarjToolsError("ABORTED");
    throw normalizeError(error);
  }

  let closed = false;
  let closePromise: Promise<void> | undefined;

  function readTool<Input extends JsonObject, Output extends Input>(
    name: SarjReadToolName,
    description: string,
    inputSchema: z.ZodType<Output, Input>,
  ): SarjReadTool<Input> {
    const execute = async (
      input: Input,
      { abortSignal }: ToolExecutionOptions<JsonObject>,
    ): Promise<SarjToolResult> => {
      if (closed) throw new SarjToolsError("CLOSED", { toolName: name });
      if (abortSignal?.aborted)
        throw new SarjToolsError("ABORTED", { toolName: name });

      const parsed = inputSchema.safeParse(input);
      if (!parsed.success)
        throw new SarjToolsError("INVALID_INPUT", { toolName: name });
      try {
        const result = await client.callTool(
          {
            name,
            arguments: parsed.data,
          },
          {
            timeout: timeoutMs,
            maxTotalTimeout: timeoutMs,
            ...(abortSignal !== undefined && { signal: abortSignal }),
          },
        );
        if (result.isError)
          throw new SarjToolsError("TOOL_ERROR", { toolName: name });
        return result;
      } catch (error) {
        // eslint-disable-next-line typescript/no-unnecessary-condition -- close() can change this captured state while the awaited MCP request is pending.
        if (closed) throw new SarjToolsError("CLOSED", { toolName: name });
        if (abortSignal?.aborted)
          throw new SarjToolsError("ABORTED", { toolName: name });
        throw normalizeError(error, name);
      }
    };
    return {
      ...tool<Input, SarjToolResult, JsonObject>({
        description,
        inputSchema,
        execute,
      }),
      execute,
    };
  }

  const tools = Object.freeze({
    listCalls: readTool(
      "listCalls",
      "List the connected organization's calls, newest first. Filter by status, scenario, and creation time; use the returned cursor for another page.",
      sarjInputSchemas.listCalls,
    ),
    getCall: readTool(
      "getCall",
      "Read one Sarj call's details, status, duration, and latest recorded outcome.",
      sarjInputSchemas.getCall,
    ),
    getCallTranscript: readTool(
      "getCallTranscript",
      "Read a Sarj call's available conversation turns, UTC times, and call offsets. Availability depends on processing and organization features.",
      sarjInputSchemas.getCallTranscript,
    ),
    getCallAnalysis: readTool(
      "getCallAnalysis",
      "Read a Sarj call's collected data, outcome, caller experience, and quality flags. Pending post-call analysis fields can be null.",
      sarjInputSchemas.getCallAnalysis,
    ),
  });

  return {
    tools,

    // eslint-disable-next-line typescript/promise-function-async -- Idempotent close must return the same cached Promise object.
    close(): Promise<void> {
      if (!closePromise) {
        closed = true;
        lifetime.abort();
        closePromise = client.close().catch((error: unknown) => {
          throw normalizeError(error);
        });
      }
      return closePromise;
    },
  };
}

const TokenSchema = z.string().regex(/^[A-Za-z0-9\-._~+/]+=*$/);
const CredentialSchema = z.union([
  z.object({ apiKey: TokenSchema, accessToken: z.never().optional() }),
  z.object({ accessToken: TokenSchema, apiKey: z.never().optional() }),
]);
function configuration(options: SarjToolsOptions) {
  const credential = CredentialSchema.safeParse(options);
  if (!credential.success) throw new SarjToolsError("CONFIGURATION");
  const token = TokenSchema.parse(
    credential.data.apiKey ?? credential.data.accessToken,
  );
  let endpoint: URL;
  try {
    endpoint = new URL(options.endpoint ?? SARJ_MCP_ENDPOINT);
  } catch {
    throw new SarjToolsError("CONFIGURATION");
  }
  const loopback = ["127.0.0.1", "localhost", "[::1]"].includes(
    endpoint.hostname,
  );
  if (
    (endpoint.protocol !== "https:" &&
      !(endpoint.protocol === "http:" && loopback)) ||
    endpoint.username !== "" ||
    endpoint.password !== "" ||
    endpoint.search !== "" ||
    endpoint.hash !== ""
  )
    throw new SarjToolsError("CONFIGURATION");
  const timeoutMs = options.timeoutMs ?? 30_000;
  if (
    !Number.isSafeInteger(timeoutMs) ||
    timeoutMs < 1 ||
    timeoutMs > 2_147_483_647
  )
    throw new SarjToolsError("CONFIGURATION");
  return { token, endpoint, timeoutMs };
}
