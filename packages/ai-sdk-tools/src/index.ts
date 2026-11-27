import {
  Client,
  StreamableHTTPClientTransport,
  type CallToolResult,
  type FetchLike,
} from '@modelcontextprotocol/client';
import { tool, type Tool, type ToolExecutionOptions } from 'ai';
import type { z } from 'zod';
import { normalizeError, SarjToolsError } from './errors.js';
import { sarjInputSchemas, type SarjReadToolName } from './schemas.js';

export { SarjToolsError, type SarjToolsErrorCode } from './errors.js';
export {
  SARJ_READ_TOOL_NAMES,
  sarjInputSchemas,
  type SarjReadToolName,
  type ListCallsInput,
  type GetCallInput,
  type GetCallTranscriptInput,
  type GetCallAnalysisInput,
} from './schemas.js';
export type SarjToolResult = CallToolResult;

export type SarjReadTool<Input> = Tool<
  Input,
  SarjToolResult,
  Record<string, unknown>
> & {
  execute: (
    input: Input,
    options: ToolExecutionOptions<Record<string, unknown>>,
  ) => Promise<SarjToolResult>;
};

export type SarjReadTools = {
  readonly [Name in SarjReadToolName]: SarjReadTool<
    z.output<(typeof sarjInputSchemas)[Name]>
  >;
};

export interface SarjTools {
  readonly tools: SarjReadTools;
  /** Idempotent. Cancels in-flight work and closes the SDK transport. */
  close(): Promise<void>;
}

export const SARJ_MCP_ENDPOINT = 'https://platform-api.sarj.ai/api/v1/mcp';
const PACKAGE_VERSION = '0.1.0';

type Credential =
  | { apiKey: string; accessToken?: never }
  | { accessToken: string; apiKey?: never };

export type SarjToolsOptions = Credential & {
  /** Trusted endpoint override, primarily for local tests. HTTPS is required except on loopback. */
  endpoint?: string | URL;
  /** Per-request deadline, including connect. Default: 30,000 milliseconds. */
  timeoutMs?: number;
  /** Optional cancellation for initialization only. Each tool also honors AI SDK's abortSignal. */
  signal?: AbortSignal;
  /** Trusted fetch implementation. Receives authenticated requests; never log its headers or bodies. */
  fetch?: FetchLike;
};

function configuration(options: SarjToolsOptions) {
  if (!options || typeof options !== 'object')
    throw new SarjToolsError('CONFIGURATION');
  const { apiKey, accessToken } = options;
  const token = apiKey ?? accessToken;
  if (
    (apiKey !== undefined && accessToken !== undefined) ||
    typeof token !== 'string' ||
    !/^[A-Za-z0-9\-._~+/]+=*$/.test(token)
  )
    throw new SarjToolsError('CONFIGURATION');

  let endpoint: URL;
  try {
    endpoint = new URL(options.endpoint ?? SARJ_MCP_ENDPOINT);
  } catch {
    throw new SarjToolsError('CONFIGURATION');
  }
  const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(
    endpoint.hostname,
  );
  if (
    (endpoint.protocol !== 'https:' &&
      !(endpoint.protocol === 'http:' && loopback)) ||
    endpoint.username ||
    endpoint.password ||
    endpoint.search ||
    endpoint.hash
  )
    throw new SarjToolsError('CONFIGURATION');

  const timeoutMs = options.timeoutMs ?? 30_000;
  if (
    !Number.isSafeInteger(timeoutMs) ||
    timeoutMs < 1 ||
    timeoutMs > 2_147_483_647
  ) {
    throw new SarjToolsError('CONFIGURATION');
  }
  return { token, endpoint, timeoutMs };
}

/**
 * Open one authenticated MCP connection and return exactly four read tools.
 * Always call close() after generateText finishes, or after consuming a streamText stream.
 */
export async function createSarjTools(
  options: SarjToolsOptions,
): Promise<SarjTools> {
  const { token, endpoint, timeoutMs } = configuration(options);
  const lifetime = new AbortController();
  const fetchImpl = options.fetch ?? globalThis.fetch;
  const boundedFetch: FetchLike = (input, init) =>
    fetchImpl(input, {
      ...init,
      signal: AbortSignal.any([
        lifetime.signal,
        AbortSignal.timeout(timeoutMs),
        ...(init?.signal ? [init.signal] : []),
      ]),
      redirect: 'error',
      cache: 'no-store',
    });
  const transport = new StreamableHTTPClientTransport(endpoint, {
    authProvider: { token: async () => token },
    fetch: boundedFetch,
    // Credentials stay at the explicitly configured endpoint, including during negotiation.
    requestInit: { redirect: 'error', cache: 'no-store' },
    redirectPolicy: 'same-origin',
  });
  const client = new Client({
    name: '@sarj-ai/ai-sdk-tools',
    version: PACKAGE_VERSION,
  });
  try {
    await client.connect(transport, {
      timeout: timeoutMs,
      maxTotalTimeout: timeoutMs,
      ...(options.signal ? { signal: options.signal } : {}),
    });
  } catch (error) {
    lifetime.abort();
    await client.close().catch(() => undefined);
    if (options.signal?.aborted) throw new SarjToolsError('ABORTED');
    throw normalizeError(error);
  }

  let closed = false;
  let closePromise: Promise<void> | undefined;

  function readTool<Input extends Record<string, unknown>>(
    name: SarjReadToolName,
    description: string,
    inputSchema: z.ZodType<Input>,
  ): SarjReadTool<Input> {
    const execute = async (
      input: Input,
      { abortSignal }: ToolExecutionOptions<Record<string, unknown>>,
    ): Promise<SarjToolResult> => {
      if (closed) throw new SarjToolsError('CLOSED', { toolName: name });
      if (abortSignal?.aborted)
        throw new SarjToolsError('ABORTED', { toolName: name });
      // Validate direct execute() calls too. Never include validation errors (which contain input).
      const parsed = inputSchema.safeParse(input);
      if (!parsed.success)
        throw new SarjToolsError('INVALID_INPUT', { toolName: name });
      try {
        const result = await client.callTool(
          {
            name,
            arguments: parsed.data,
          },
          {
            timeout: timeoutMs,
            maxTotalTimeout: timeoutMs,
            ...(abortSignal ? { signal: abortSignal } : {}),
          },
        );
        if (result.isError)
          throw new SarjToolsError('TOOL_ERROR', { toolName: name });
        return result;
      } catch (error) {
        if (closed) throw new SarjToolsError('CLOSED', { toolName: name });
        if (abortSignal?.aborted)
          throw new SarjToolsError('ABORTED', { toolName: name });
        throw normalizeError(error, name);
      }
    };
    return {
      ...tool<Input, SarjToolResult, Record<string, unknown>>({
        description,
        inputSchema,
        execute,
      }),
      execute,
    };
  }

  const tools = Object.freeze({
    listCalls: readTool(
      'listCalls',
      "List the connected organization's calls, newest first. Filter by status, scenario, and creation time; use the returned cursor for another page.",
      sarjInputSchemas.listCalls,
    ),
    getCall: readTool(
      'getCall',
      "Read one Sarj call's details, status, duration, and latest recorded outcome.",
      sarjInputSchemas.getCall,
    ),
    getCallTranscript: readTool(
      'getCallTranscript',
      "Read a Sarj call's available conversation turns, UTC times, and call offsets. Availability depends on processing and organization features.",
      sarjInputSchemas.getCallTranscript,
    ),
    getCallAnalysis: readTool(
      'getCallAnalysis',
      "Read a Sarj call's collected data, outcome, caller experience, and quality flags. Pending post-call analysis fields can be null.",
      sarjInputSchemas.getCallAnalysis,
    ),
  });

  return {
    tools,
    /** Idempotent. Cancels in-flight work and closes the SDK transport; no credential is persisted. */
    close(): Promise<void> {
      if (!closePromise) {
        closed = true;
        lifetime.abort();
        closePromise = client.close().catch((error) => {
          throw normalizeError(error);
        });
      }
      return closePromise;
    },
  };
}
