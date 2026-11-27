import assert from 'node:assert/strict';
import { inspect } from 'node:util';
import { test } from 'node:test';
import type { ToolExecutionOptions } from 'ai';
import {
  createSarjTools,
  SARJ_READ_TOOL_NAMES,
  SarjToolsError,
  type SarjTools,
  type SarjToolResult,
  type SarjReadToolName,
} from '../src/index.js';
import {
  openSyntheticMcp,
  SYNTHETIC_CALL_ID,
  SYNTHETIC_TOKEN,
} from '../examples/synthetic-mcp.js';

async function execute(
  instance: SarjTools,
  name: SarjReadToolName,
  input: unknown,
  abortSignal?: AbortSignal,
) {
  const run = instance.tools[name].execute as (
    input: unknown,
    options: ToolExecutionOptions<unknown>,
  ) => Promise<SarjToolResult>;
  return run(input, {
    toolCallId: 'synthetic-tool-call',
    messages: [],
    context: undefined,
    ...(abortSignal ? { abortSignal } : {}),
  });
}

function errorCode(code: SarjToolsError['code'], status?: number) {
  return (error: unknown) => {
    assert(error instanceof SarjToolsError);
    assert.equal(error.code, code);
    if (status !== undefined) assert.equal(error.status, status);
    return true;
  };
}

for (const json of [true, false]) {
  test(`all four tools over authenticated ${json ? 'JSON' : 'SSE'} HTTP with SDK session handling`, async (t) => {
    const server = await openSyntheticMcp({ json });
    t.after(() => server.close());
    const instance = await createSarjTools({
      apiKey: SYNTHETIC_TOKEN,
      endpoint: server.endpoint,
    });
    t.after(() => instance.close());
    assert.deepEqual(Object.keys(instance.tools), SARJ_READ_TOOL_NAMES);
    assert(Object.isFrozen(instance.tools));
    assert.equal('startCall' in instance.tools, false);
    assert.equal('client' in instance, false);

    const list = await execute(instance, 'listCalls', {
      status: 'completed',
      limit: 2,
      scenario_id: null,
      created_from: '2026-01-01T00:00:00Z',
      created_to: '2026-02-01T01:00:00+01:00',
      cursor: 'synthetic-cursor',
      organization_id: null,
    });
    assert.deepEqual(list.structuredContent, {
      calls: [{ id: SYNTHETIC_CALL_ID, status: 'completed' }],
      next_cursor: null,
    });
    await Promise.all(
      SARJ_READ_TOOL_NAMES.slice(1).map((name) =>
        execute(instance, name, { call_id: SYNTHETIC_CALL_ID }),
      ),
    );
    assert.deepEqual(
      server.calls.map((call) => call.name).sort(),
      [...SARJ_READ_TOOL_NAMES].sort(),
    );
    assert.equal(server.calls[0]?.args.cursor, 'synthetic-cursor');
    assert.equal(server.requests[0]?.message.method, 'initialize');
    assert(
      server.requests.every(
        (req) =>
          req.headers.get('authorization') === `Bearer ${SYNTHETIC_TOKEN}`,
      ),
    );
    const calls = server.requests.filter(
      (req) => req.message.method === 'tools/call',
    );
    const session = calls[0]?.headers.get('mcp-session-id');
    assert(session);
    assert(calls.every((req) => req.headers.get('mcp-session-id') === session));
    assert(
      calls.every(
        (req) => req.headers.get('mcp-protocol-version') === '2025-11-25',
      ),
    );
    assert(!server.requests.some((req) => req.message.method === 'tools/list'));
  });
}

test('separate instances never share credentials or sessions', async (t) => {
  const server = await openSyntheticMcp({
    tokens: ['synthetic-tenant-a', 'synthetic-tenant-b'],
  });
  t.after(() => server.close());
  const [a, b] = await Promise.all(
    ['a', 'b'].map((tenant) =>
      createSarjTools({
        accessToken: `synthetic-tenant-${tenant}`,
        endpoint: server.endpoint,
      }),
    ),
  );
  assert(a && b);
  t.after(async () => {
    await Promise.all([a.close(), b.close()]);
  });
  await Promise.all([
    execute(a, 'listCalls', { cursor: 'tenant-a' }),
    execute(b, 'listCalls', { cursor: 'tenant-b' }),
  ]);
  const calls = server.requests.filter(
    (req) => req.message.method === 'tools/call',
  );
  for (const call of calls) {
    const tenant = call.message.params?.arguments?.cursor;
    assert.equal(
      call.headers.get('authorization'),
      `Bearer synthetic-${tenant}`,
    );
    assert.equal(call.message.params?.arguments?.limit, undefined);
  }
  assert.notEqual(
    calls[0]?.headers.get('mcp-session-id'),
    calls[1]?.headers.get('mcp-session-id'),
  );
});

test('stateless MCP responses do not require an invented session id', async (t) => {
  const server = await openSyntheticMcp({ stateless: true });
  t.after(() => server.close());
  const instance = await createSarjTools({
    apiKey: SYNTHETIC_TOKEN,
    endpoint: server.endpoint,
  });
  t.after(() => instance.close());
  await execute(instance, 'listCalls', {});
  assert(
    server.requests.every((req) => req.headers.get('mcp-session-id') === null),
  );
});

test('input bounds, unknown properties, UUIDs, and status are checked before network calls', async (t) => {
  const server = await openSyntheticMcp();
  t.after(() => server.close());
  const instance = await createSarjTools({
    apiKey: SYNTHETIC_TOKEN,
    endpoint: server.endpoint,
  });
  t.after(() => instance.close());
  const invalid = [
    { limit: 0 },
    { limit: 101 },
    { limit: 1.5 },
    { status: 'invented' },
    { cursor: 'x'.repeat(129) },
    { scenario_id: 'invalid' },
    { organization_id: 'invalid' },
    { created_from: 'yesterday' },
    { name: 'startCall' },
    { extra: true },
  ];
  for (const input of invalid)
    await assert.rejects(
      execute(instance, 'listCalls', input),
      errorCode('INVALID_INPUT'),
    );
  for (const name of ['getCallTranscript', 'getCallAnalysis'] as const) {
    await assert.rejects(
      execute(instance, name, { call_id: 'invalid' }),
      errorCode('INVALID_INPUT'),
    );
  }
  await assert.rejects(
    execute(instance, 'getCall', {}),
    errorCode('INVALID_INPUT'),
  );
  assert.equal(server.calls.length, 0);
});

test('invalid credentials and endpoints are rejected without a request or credential echo', async () => {
  let requested = false;
  const fetch: typeof globalThis.fetch = async () => {
    requested = true;
    throw new Error('must not run');
  };
  for (const config of [
    { apiKey: '' },
    { apiKey: 'Bearer synthetic-token' },
    { apiKey: 'synthetic\r\nheader' },
    { apiKey: 'synthetic', accessToken: 'synthetic' },
    { apiKey: 'synthetic', endpoint: 'http://example.com/mcp' },
    { apiKey: 'synthetic', endpoint: 'https://user:synthetic@example.com/mcp' },
    {
      apiKey: 'synthetic',
      endpoint: 'https://example.com/mcp?token=synthetic',
    },
    { apiKey: 'synthetic', endpoint: 'https://example.com/mcp#synthetic' },
    { apiKey: 'synthetic', timeoutMs: 0 },
    { apiKey: 'synthetic', timeoutMs: Infinity },
  ]) {
    // Invalid configuration is intentionally constructed to verify runtime validation.
    await assert.rejects(
      createSarjTools({ ...config, fetch } as Parameters<
        typeof createSarjTools
      >[0]),
      (error) => {
        assert(error instanceof SarjToolsError);
        assert.equal(error.code, 'CONFIGURATION');
        assert(!inspect(error).includes('synthetic'));
        return true;
      },
    );
  }
  assert.equal(requested, false);
});

test('missing credentials never fall back to a global environment value', async () => {
  const previous = process.env.SARJ_API_KEY;
  process.env.SARJ_API_KEY = 'synthetic-global-token';
  try {
    await assert.rejects(
      createSarjTools({} as Parameters<typeof createSarjTools>[0]),
      errorCode('CONFIGURATION'),
    );
  } finally {
    if (previous === undefined) delete process.env.SARJ_API_KEY;
    else process.env.SARJ_API_KEY = previous;
  }
});

for (const status of [401, 403, 500]) {
  test(`HTTP ${status} at connect produces a sanitized typed error`, async (t) => {
    const server = await openSyntheticMcp({
      respond: () => new Response('synthetic-sensitive-body', { status }),
    });
    t.after(() => server.close());
    await assert.rejects(
      createSarjTools({
        apiKey: 'synthetic-private-token',
        endpoint: server.endpoint,
      }),
      (error) => {
        errorCode(
          status === 401
            ? 'AUTHENTICATION'
            : status === 403
              ? 'AUTHORIZATION'
              : 'CONNECTION',
          status,
        )(error);
        assert(!inspect(error).includes('synthetic-sensitive-body'));
        assert(!inspect(error).includes('synthetic-private-token'));
        assert(!('cause' in (error as Error)));
        return true;
      },
    );
  });
}

for (const status of [401, 403]) {
  test(`HTTP ${status} during a tool call remains typed and does not trigger credential discovery`, async (t) => {
    const server = await openSyntheticMcp({
      respond: (_request, message) =>
        message.method === 'tools/call'
          ? new Response('synthetic-sensitive-denial', { status })
          : undefined,
    });
    t.after(() => server.close());
    const instance = await createSarjTools({
      apiKey: SYNTHETIC_TOKEN,
      endpoint: server.endpoint,
    });
    t.after(() => instance.close());
    await assert.rejects(
      execute(instance, 'listCalls', {}),
      errorCode(status === 401 ? 'AUTHENTICATION' : 'AUTHORIZATION', status),
    );
    assert(
      server.requests.every((req) => new URL(req.url).pathname === '/mcp'),
    );
    assert.equal(
      server.requests.filter((req) => req.message.method === 'tools/call')
        .length,
      1,
    );
  });
}

test('custom fetch errors are sanitized rather than retained as credential-bearing causes', async () => {
  await assert.rejects(
    createSarjTools({
      apiKey: SYNTHETIC_TOKEN,
      fetch: async () => {
        throw new Error(`synthetic-sensitive-fetch-error ${SYNTHETIC_TOKEN}`);
      },
    }),
    (error) => {
      errorCode('CONNECTION')(error);
      assert(!inspect(error).includes('synthetic-sensitive-fetch-error'));
      assert(!inspect(error).includes(SYNTHETIC_TOKEN));
      assert(!('cause' in (error as Error)));
      return true;
    },
  );
});

test('MCP isError is never returned as a successful result or echoed', async (t) => {
  const server = await openSyntheticMcp({
    call: () => ({
      isError: true,
      content: [{ type: 'text', text: 'synthetic-sensitive-tool-error' }],
    }),
  });
  t.after(() => server.close());
  const instance = await createSarjTools({
    apiKey: SYNTHETIC_TOKEN,
    endpoint: server.endpoint,
  });
  t.after(() => instance.close());
  await assert.rejects(
    execute(instance, 'getCall', { call_id: SYNTHETIC_CALL_ID }),
    (error) => {
      errorCode('TOOL_ERROR')(error);
      assert.equal((error as SarjToolsError).toolName, 'getCall');
      assert(!inspect(error).includes('synthetic-sensitive-tool-error'));
      return true;
    },
  );
});

for (const malformed of [false, true]) {
  test(`${malformed ? 'malformed result' : 'JSON-RPC error'} is rejected without raw server content`, async (t) => {
    const server = await openSyntheticMcp({
      respond: (_request, message) =>
        message.method === 'tools/call'
          ? Response.json({
              jsonrpc: '2.0',
              id: message.id,
              ...(malformed
                ? {
                    result: {
                      content: [{ type: 'text', text: 42 }],
                      synthetic: 'sensitive',
                    },
                  }
                : {
                    error: {
                      code: -32602,
                      message: 'synthetic-sensitive-error',
                      data: 'synthetic-private-token',
                    },
                  }),
            })
          : undefined,
    });
    t.after(() => server.close());
    const instance = await createSarjTools({
      apiKey: SYNTHETIC_TOKEN,
      endpoint: server.endpoint,
    });
    t.after(() => instance.close());
    await assert.rejects(execute(instance, 'listCalls', {}), (error) => {
      errorCode('PROTOCOL')(error);
      assert(!inspect(error).includes('synthetic-sensitive'));
      assert(!inspect(error).includes('synthetic-private-token'));
      return true;
    });
  });
}

test('text-only MCP results are preserved without guessing a JSON response schema', async (t) => {
  const content = [
    { type: 'text' as const, text: 'Synthetic transcript content.' },
  ];
  const server = await openSyntheticMcp({ call: () => ({ content }) });
  t.after(() => server.close());
  const instance = await createSarjTools({
    apiKey: SYNTHETIC_TOKEN,
    endpoint: server.endpoint,
  });
  t.after(() => instance.close());
  const result = await execute(instance, 'getCallTranscript', {
    call_id: SYNTHETIC_CALL_ID,
  });
  assert.deepEqual(result.content, content);
  assert.equal(result.structuredContent, undefined);
});

test('close is idempotent and closed tools cannot call the server', async (t) => {
  const server = await openSyntheticMcp();
  t.after(() => server.close());
  const instance = await createSarjTools({
    apiKey: SYNTHETIC_TOKEN,
    endpoint: server.endpoint,
  });
  const first = instance.close();
  assert.equal(instance.close(), first);
  await first;
  await assert.rejects(execute(instance, 'listCalls', {}), errorCode('CLOSED'));
  assert.equal(server.calls.length, 0);
});

test('close cancels in-flight tool work', async (t) => {
  let received: () => void = () => undefined;
  const started = new Promise<void>((resolve) => {
    received = resolve;
  });
  const server = await openSyntheticMcp({
    respond: async (_request, message) => {
      if (message.method === 'tools/call') {
        received();
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
      return undefined;
    },
  });
  t.after(() => server.close());
  const instance = await createSarjTools({
    apiKey: SYNTHETIC_TOKEN,
    endpoint: server.endpoint,
  });
  const pending = assert.rejects(
    execute(instance, 'listCalls', {}),
    errorCode('CLOSED'),
  );
  await started;
  await instance.close();
  await pending;
});

test('AI SDK abortSignal cancels an in-flight request and preserves the connection', async (t) => {
  const server = await openSyntheticMcp({
    respond: async (_request, message) => {
      if (
        message.method === 'tools/call' &&
        message.params?.arguments?.cursor === 'wait'
      ) {
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
      return undefined;
    },
  });
  t.after(() => server.close());
  const instance = await createSarjTools({
    apiKey: SYNTHETIC_TOKEN,
    endpoint: server.endpoint,
  });
  t.after(() => instance.close());
  const abort = new AbortController();
  const pending = execute(
    instance,
    'listCalls',
    { cursor: 'wait' },
    abort.signal,
  );
  setTimeout(() => abort.abort(), 25);
  await assert.rejects(pending, errorCode('ABORTED'));
  await execute(instance, 'listCalls', {});
});

test('configured deadlines bound tool execution', async (t) => {
  const server = await openSyntheticMcp({
    respond: async (_request, message) => {
      if (message.method === 'tools/call')
        await new Promise((resolve) => setTimeout(resolve, 250));
      return undefined;
    },
  });
  t.after(() => server.close());
  const instance = await createSarjTools({
    apiKey: SYNTHETIC_TOKEN,
    endpoint: server.endpoint,
    timeoutMs: 100,
  });
  t.after(() => instance.close());
  await assert.rejects(
    execute(instance, 'listCalls', {}),
    errorCode('TIMEOUT'),
  );
});

test('initialization can be cancelled', async (t) => {
  const server = await openSyntheticMcp({
    respond: async () => {
      await new Promise((resolve) => setTimeout(resolve, 200));
      return new Response('Synthetic slow connection.', { status: 503 });
    },
  });
  t.after(() => server.close());
  const controller = new AbortController();
  const pending = createSarjTools({
    apiKey: SYNTHETIC_TOKEN,
    endpoint: server.endpoint,
    signal: controller.signal,
  });
  setTimeout(() => controller.abort(), 25);
  await assert.rejects(pending, errorCode('ABORTED'));
});

test('initialization has a bounded deadline', async (t) => {
  const server = await openSyntheticMcp({
    respond: async () => {
      await new Promise((resolve) => setTimeout(resolve, 200));
      return new Response('Synthetic slow initialization.', { status: 503 });
    },
  });
  t.after(() => server.close());
  await assert.rejects(
    createSarjTools({
      apiKey: SYNTHETIC_TOKEN,
      endpoint: server.endpoint,
      timeoutMs: 50,
    }),
    errorCode('TIMEOUT'),
  );
});

test('redirects are refused before forwarding authentication to another endpoint', async (t) => {
  let redirectedRequests = 0;
  const destination = await openSyntheticMcp({
    respond: () => {
      redirectedRequests++;
      return new Response('must not receive a credential', { status: 500 });
    },
  });
  t.after(() => destination.close());
  const origin = await openSyntheticMcp({
    respond: () =>
      new Response(null, {
        status: 307,
        headers: { location: destination.endpoint },
      }),
  });
  t.after(() => origin.close());
  await assert.rejects(
    createSarjTools({ apiKey: SYNTHETIC_TOKEN, endpoint: origin.endpoint }),
    errorCode('CONNECTION'),
  );
  assert.equal(redirectedRequests, 0);
});
