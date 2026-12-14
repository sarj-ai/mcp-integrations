import assert from "node:assert/strict";
import test from "node:test";

import { main } from "../read-calls.ts";

const auth = { "api_key": "DEMO_ONLY_DO_NOT_USE" };
const id = "00000000-0000-4000-8000-000000000001";
const ok = (data: unknown) => Response.json({ data });
async function withFetch<T>(fetcher: typeof fetch, action: () => Promise<T>) {
  const previous = fetch;
  globalThis.fetch = fetcher;
  try {
    return await action();
  } finally {
    globalThis.fetch = previous;
  }
}

for (const [operation, suffix] of [
  ["listCalls", "?limit=20"],
  ["getCall", `/${id}`],
  ["getCallTranscript", `/${id}/transcript`],
  ["getCallAnalysis", `/${id}/analysis`],
] as const) {
  await test(`${operation} uses its existing REST GET with the user credential`, async () => {
    await withFetch(
      async (url, init) => {
        assert.equal(
          requestUrl(url),
          `https://platform-api.sarj.ai/api/v1/calls${suffix}`,
        );
        assert.equal(init?.method, "GET");
        assert.equal(init.redirect, "error");
        assert.equal(
          new Headers(init.headers).get("Authorization"),
          `Bearer ${auth["api_key"]}`,
        );
        assert.ok(init.signal instanceof AbortSignal);
        return ok({ synthetic: true });
      },
      async () =>
        assert.deepEqual(await main(auth, operation, id), {
          synthetic: true,
        }),
    );
  });
}

await test("list filters and cursor are encoded without automatic pagination", async () => {
  let count = 0;
  await withFetch(
    async (url) => {
      assert.ok(url instanceof URL);
      count++;
      assert.equal(url.searchParams.get("limit"), "2");
      assert.equal(url.searchParams.get("status"), "completed");
      assert.equal(url.searchParams.get("scenario_id"), id);
      assert.equal(
        url.searchParams.get("created_from"),
        "2026-11-01T00:00:00Z",
      );
      assert.equal(url.searchParams.get("cursor"), "opaque+cursor=");
      assert.equal(url.searchParams.has("organization_id"), false);
      return ok({ calls: [], "next_cursor": "more" });
    },
    async () => {
      assert.deepEqual(
        await main(
          auth,
          "listCalls",
          undefined,
          2,
          "completed",
          id,
          "2026-11-01T00:00:00Z",
          "2026-11-02T00:00:00Z",
          "opaque+cursor=",
        ),
        { calls: [], "next_cursor": "more" },
      );
      assert.equal(count, 1);
    },
  );
});

for (const [name, args] of [
  ["credential", [{ "api_key": "bad\r\nInjected: secret" }]],
  ["operation", [auth, "createCall"]],
  ["missing call id", [auth, "getCall"]],
  ["path injection", [auth, "getCallTranscript", "../other"]],
  ["page limit", [auth, "listCalls", undefined, 101]],
  ["fractional limit", [auth, "listCalls", undefined, 1.5]],
  ["status", [auth, "listCalls", undefined, 1, "invalid"]],
  ["scenario", [auth, "listCalls", undefined, 1, undefined, "../other"]],
  [
    "timestamp",
    [auth, "listCalls", undefined, 1, undefined, undefined, "tomorrow"],
  ],
  [
    "date ordering",
    [
      auth,
      "listCalls",
      undefined,
      1,
      undefined,
      undefined,
      "2026-11-02T00:00:00Z",
      "2026-11-01T00:00:00Z",
    ],
  ],
  [
    "cursor length",
    [
      auth,
      "listCalls",
      undefined,
      1,
      undefined,
      undefined,
      undefined,
      undefined,
      "x".repeat(129),
    ],
  ],
] as const) {
  await test(`rejects invalid ${name} before a network request`, async () => {
    await withFetch(
      () => {
        throw new Error("network must not be called");
      },
      async () => {
        await assert.rejects(
          Promise.resolve(Reflect.apply(main, undefined, args)),
          (error: unknown) =>
            error instanceof Error &&
            !error.message.includes("network must not be called") &&
            !error.message.includes("Injected"),
        );
      },
    );
  });
}

for (const status of [401, 403, 404, 422, 429, 500] as const) {
  await test(`HTTP ${String(status)} returns a safe error without remote content`, async () => {
    await withFetch(
      async () =>
        new Response(`DO_NOT_EXPOSE_REMOTE_BODY ${auth["api_key"]}`, {
          status,
        }),
      async () => {
        await assert.rejects(
          main(auth),
          (error: unknown) =>
            error instanceof Error &&
            !error.message.includes("DO_NOT_EXPOSE") &&
            !error.message.includes(auth["api_key"]),
        );
      },
    );
  });
}

await test("invalid JSON and missing data are safely rejected", async () => {
  for (const text of [
    `DO_NOT_EXPOSE_${auth["api_key"]}`,
    '{"unexpected":true}',
  ]) {
    await withFetch(
      async () => new Response(text),
      async () => {
        await assert.rejects(
          main(auth),
          (error: unknown) =>
            error instanceof Error && !error.message.includes(auth["api_key"]),
        );
      },
    );
  }
});

await test("bounds response size", async () => {
  await withFetch(
    async () => new Response("x".repeat(2 * 1024 * 1024 + 1)),
    async () => {
      await assert.rejects(main(auth), /response is too large/);
    },
  );
});

await test("transport exceptions cannot leak credential-bearing messages", async () => {
  await withFetch(
    async () => {
      throw new Error(`DO_NOT_EXPOSE ${auth["api_key"]}`);
    },
    async () => {
      await assert.rejects(
        main(auth),
        (error: unknown) =>
          error instanceof Error &&
          error.message ===
            "Sarj read failed. Check connectivity and try again.",
      );
    },
  );
});

await test("the deadline aborts the active request and reports a safe timeout", async (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const reading = withFetch(
    async (_url, init) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener(
          "abort",
          () => reject(new Error("private transport detail")),
          { once: true },
        );
      }),
    async () => {
      await assert.rejects(main(auth), /30-second deadline/);
    },
  );
  context.mock.timers.tick(30_000);
  await reading;
  context.mock.timers.reset();
});

function requestUrl(input: Parameters<typeof fetch>[0]): string {
  return input instanceof Request ? input.url : input.toString();
}
