import { hash, timingSafeEqual, randomUUID } from "node:crypto";
import { once } from "node:events";
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";

import {
  McpServer,
  WebStandardStreamableHTTPServerTransport,
  type CallToolResult,
} from "@modelcontextprotocol/server";
import { z } from "zod";

export const SYNTHETIC_CALL_ID = "11111111-1111-4111-8111-111111111111";
export const SYNTHETIC_TOKEN = "synthetic-read-token";
const names = [
  "listCalls",
  "getCall",
  "getCallTranscript",
  "getCallAnalysis",
  "startCall",
] as const;
type JsonObject = Record<string, unknown>;
const ArgumentsSchema = z.record(z.string(), z.unknown());
const MessageSchema = z.looseObject({
  jsonrpc: z.string().optional(),
  id: z.union([z.number(), z.string()]).optional(),
  method: z.string().optional(),
  params: z
    .looseObject({
      name: z.string().optional(),
      arguments: ArgumentsSchema.optional(),
    })
    .optional(),
});
const AddressSchema = z.object({
  port: z.number().check(z.int()).min(0).max(65_535),
});
export type SyntheticMessage = z.output<typeof MessageSchema>;
export interface SyntheticOptions {
  json?: boolean;
  stateless?: boolean;
  tokens?: string[];
  respond?: (
    request: Request,
    message: SyntheticMessage,
  ) => Response | undefined | Promise<Response | undefined>;
  call?: (
    name: string,
    args: JsonObject,
  ) => CallToolResult | Promise<CallToolResult>;
}
export async function openSyntheticMcp(options: SyntheticOptions = {}) {
  const requests: {
    method: string;
    url: string;
    headers: Headers;
    message: SyntheticMessage;
  }[] = [];
  const calls: { name: string; args: JsonObject }[] = [];
  const sessions = new Map<string, WebStandardStreamableHTTPServerTransport>();
  const servers = new Set<McpServer>();
  const readers = new Set<ReadableStreamDefaultReader<Uint8Array>>();
  let endpoint = "";
  async function handle(req: IncomingMessage, res: ServerResponse) {
    const { request, message } = await readRequest(req);
    requests.push({
      method: request.method,
      url: request.url,
      headers: request.headers,
      message,
    });
    await writeResponse(res, await responseFor(request, message));
  }

  async function responseFor(
    request: Request,
    message: SyntheticMessage,
  ): Promise<Response> {
    const override = await options.respond?.(request, message);
    if (override !== undefined) return override;
    const authorized = (options.tokens ?? [SYNTHETIC_TOKEN]).some((token) =>
      timingSafeEqual(
        hash("sha256", request.headers.get("authorization") ?? "", "buffer"),
        hash("sha256", `Bearer ${token}`, "buffer"),
      ),
    );
    if (!authorized)
      return new Response("Synthetic authentication denied.", {
        status: 401,
        headers: { "www-authenticate": 'Bearer realm="synthetic"' },
      });
    const sessionId = request.headers.get("mcp-session-id");
    const transport =
      message.method === "initialize" || options.stateless
        ? await createSession()
        : sessionId === null
          ? undefined
          : sessions.get(sessionId);
    return transport === undefined
      ? new Response("Synthetic session not found.", { status: 404 })
      : transport.handleRequest(request);
  }

  async function createSession() {
    const server = new McpServer(
      { name: "synthetic-sarj", version: "0.0.0" },
      { supportedProtocolVersions: ["2025-11-25"] },
    );
    for (const name of names) {
      server.registerTool(
        name,
        { inputSchema: ArgumentsSchema },
        async (args) => {
          calls.push({ name, args });
          return options.call
            ? options.call(name, args)
            : {
                content: [{ type: "text", text: "Synthetic MCP result." }],
                structuredContent:
                  name === "listCalls"
                    ? {
                        calls: [{ id: SYNTHETIC_CALL_ID, status: "completed" }],
                        "next_cursor": null,
                      }
                    : { id: SYNTHETIC_CALL_ID, synthetic: true, tool: name },
              };
        },
      );
    }
    const transport = new WebStandardStreamableHTTPServerTransport({
      enableJsonResponse: options.json ?? true,
      sessionIdGenerator: options.stateless ? undefined : randomUUID,
      onsessioninitialized: (id) => {
        sessions.set(id, transport);
      },
      keepAliveMs: 0,
    });
    servers.add(server);
    await server.connect(transport);
    return transport;
  }

  async function readRequest(req: IncomingMessage) {
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      const value: unknown = chunk;
      if (!Buffer.isBuffer(value))
        throw new TypeError("Unexpected synthetic HTTP chunk.");
      chunks.push(value);
    }
    const body = Buffer.concat(chunks);
    const headers = new Headers();
    for (const [key, value] of Object.entries(req.headers))
      if (value !== undefined)
        headers.set(key, Array.isArray(value) ? value.join(", ") : value);
    const init: RequestInit = { method: req.method ?? "GET", headers };
    if (body.length > 0) init.body = body;
    const request = new Request(new URL(req.url ?? "/mcp", endpoint), init);
    const message =
      body.length > 0 ? MessageSchema.parse(JSON.parse(body.toString())) : {};
    return { request, message };
  }

  async function writeResponse(res: ServerResponse, response: Response) {
    res.writeHead(response.status, Object.fromEntries(response.headers));
    if (response.body === null) {
      res.end();
      return;
    }
    const reader = response.body.getReader();
    readers.add(reader);
    const cancel = () => {
      void reader.cancel().catch(() => {
        readers.delete(reader);
      });
    };
    res.on("close", cancel);
    try {
      for (;;) {
        // eslint-disable-next-line no-await-in-loop -- Read one stream chunk at a time to preserve response backpressure.
        const part = await reader.read();
        if (part.done) break;
        // eslint-disable-next-line no-await-in-loop -- The HTTP response must drain before receiving another chunk.
        if (!res.write(part.value)) await once(res, "drain");
      }
    } finally {
      res.off("close", cancel);
      readers.delete(reader);
      reader.releaseLock();
    }
    res.end();
  }
  const http = createServer((req, res) => {
    void handle(req, res).catch(() => {
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
  });
  http.listen(0, "127.0.0.1");
  await once(http, "listening");
  const address = AddressSchema.parse(http.address());
  endpoint = `http://127.0.0.1:${String(address.port)}/mcp`;
  return {
    endpoint,
    requests,
    calls,
    async close() {
      for (const reader of readers) {
        // eslint-disable-next-line no-await-in-loop -- Shutdown cancels each owned response before closing its server transport.
        await reader.cancel().catch(() => {
          readers.delete(reader);
        });
      }
      for (const server of servers) {
        // eslint-disable-next-line no-await-in-loop -- Server sessions close sequentially during fixture shutdown.
        await server.close();
      }
      const closing = new Promise<void>((resolve, reject) => {
        http.close((error) => {
          if (error) reject(error);
          else resolve();
        });
      });
      http.closeAllConnections();
      await closing;
    },
  };
}
