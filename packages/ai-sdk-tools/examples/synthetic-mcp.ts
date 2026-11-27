// Local-only fixture. Every value, token, and response in this file is synthetic.
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { once } from 'node:events';
import {
  McpServer,
  WebStandardStreamableHTTPServerTransport,
  type CallToolResult,
} from '@modelcontextprotocol/server';
import { z } from 'zod';

export const SYNTHETIC_CALL_ID = '11111111-1111-4111-8111-111111111111';
export const SYNTHETIC_TOKEN = 'synthetic-read-token';
const names = [
  'listCalls',
  'getCall',
  'getCallTranscript',
  'getCallAnalysis',
  'startCall',
];

export interface SyntheticMessage {
  jsonrpc?: string;
  id?: number | string;
  method?: string;
  params?: { name?: string; arguments?: Record<string, unknown> };
}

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
    args: Record<string, unknown>,
  ) => CallToolResult | Promise<CallToolResult>;
}

/** A real loopback HTTP server using the official MCP server transport. */
export async function openSyntheticMcp(options: SyntheticOptions = {}) {
  const requests: {
    method: string;
    url: string;
    headers: Headers;
    message: SyntheticMessage;
  }[] = [];
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const sessions = new Map<string, WebStandardStreamableHTTPServerTransport>();
  const servers = new Set<McpServer>();
  const readers = new Set<ReadableStreamDefaultReader<Uint8Array>>();
  let endpoint = '';

  async function createSession() {
    const server = new McpServer(
      { name: 'synthetic-sarj', version: '0.0.0' },
      {
        supportedProtocolVersions: ['2025-11-25'],
      },
    );
    for (const name of names) {
      server.registerTool(
        name,
        { inputSchema: z.record(z.string(), z.unknown()) },
        async (args) => {
          calls.push({ name, args });
          return options.call
            ? options.call(name, args)
            : {
                content: [{ type: 'text', text: 'Synthetic MCP result.' }],
                structuredContent:
                  name === 'listCalls'
                    ? {
                        calls: [{ id: SYNTHETIC_CALL_ID, status: 'completed' }],
                        next_cursor: null,
                      }
                    : { id: SYNTHETIC_CALL_ID, synthetic: true, tool: name },
              };
        },
      );
    }
    const transport = new WebStandardStreamableHTTPServerTransport({
      enableJsonResponse: options.json ?? true,
      sessionIdGenerator: options.stateless ? undefined : () => randomUUID(),
      onsessioninitialized: (id) => {
        sessions.set(id, transport);
      },
      keepAliveMs: 0,
    });
    servers.add(server);
    await server.connect(transport);
    return transport;
  }

  const http = createServer(async (req, res) => {
    try {
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(Buffer.from(chunk));
      const body = Buffer.concat(chunks);
      const headers = new Headers();
      for (const [key, value] of Object.entries(req.headers)) {
        if (value !== undefined)
          headers.set(key, Array.isArray(value) ? value.join(', ') : value);
      }
      const request = new Request(new URL(req.url ?? '/mcp', endpoint), {
        method: req.method ?? 'GET',
        headers,
        ...(body.length ? { body } : {}),
      });
      const message: SyntheticMessage = body.length
        ? JSON.parse(body.toString())
        : {};
      requests.push({
        method: request.method,
        url: request.url,
        headers,
        message,
      });

      let response = await options.respond?.(request, message);
      if (
        !response &&
        !(options.tokens ?? [SYNTHETIC_TOKEN]).some(
          (token) => headers.get('authorization') === `Bearer ${token}`,
        )
      ) {
        response = new Response('Synthetic authentication denied.', {
          status: 401,
          headers: { 'www-authenticate': 'Bearer realm="synthetic"' },
        });
      }
      if (!response) {
        const sessionId = headers.get('mcp-session-id');
        const transport =
          message.method === 'initialize' || options.stateless
            ? await createSession()
            : sessionId
              ? sessions.get(sessionId)
              : undefined;
        response = transport
          ? await transport.handleRequest(request)
          : new Response('Synthetic session not found.', { status: 404 });
      }
      res.writeHead(response.status, Object.fromEntries(response.headers));
      if (!response.body) {
        res.end();
        return;
      }
      const reader = response.body.getReader();
      readers.add(reader);
      res.on('close', () => {
        void reader.cancel().catch(() => undefined);
      });
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          if (!res.write(value)) await once(res, 'drain');
        }
      } finally {
        readers.delete(reader);
      }
      res.end();
    } catch {
      if (!res.headersSent) res.writeHead(500);
      res.end();
    }
  });
  http.listen(0, '127.0.0.1');
  await once(http, 'listening');
  const address = http.address();
  if (!address || typeof address === 'string')
    throw new Error('Synthetic server did not bind.');
  endpoint = `http://127.0.0.1:${address.port}/mcp`;

  return {
    endpoint,
    requests,
    calls,
    async close() {
      await Promise.all(
        [...readers].map((reader) => reader.cancel().catch(() => undefined)),
      );
      await Promise.all([...servers].map((server) => server.close()));
      const closing = new Promise<void>((resolve, reject) => {
        http.close((error) => (error ? reject(error) : resolve()));
      });
      http.closeAllConnections();
      await closing;
    },
  };
}
