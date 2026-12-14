import assert from "node:assert/strict";
import test from "node:test";

import { ReadClient, ReadError, callLink } from "../src/api.js";

export const id = "00000000-0000-4000-8000-000000000001";
export const row = {
  id,
  status: "completed",
  "created_at": "2026-12-08T10:00:00Z",
  duration: 42,
  outcome: null,
};
export const response = (data: unknown) => Response.json({ data });
const signal = () => new AbortController().signal;

await test("four operations use the fixed Sarj reads and never follow redirects", async () => {
  const requests: { url: string; init?: RequestInit }[] = [];
  const client = new ReadClient(
    "SYNTHETIC_ORG_A",
    async (url, init) => {
      requests.push({
        url: requestUrl(url),
        ...(!(init === undefined) && { init }),
      });
      const path = new URL(requestUrl(url)).pathname;
      if (path.endsWith("/calls"))
        return response({ calls: [row], "next_cursor": "opaque+cursor=" });
      return response(
        path.endsWith(id) ? { id, report: null } : { "call_id": id, turns: [] },
      );
    },
    30_000,
    "production",
  );
  const page = await client.list(
    {
      status: "completed",
      "scenario_id": id,
      "created_from": "2026-12-01T00:00:00Z",
      "created_to": "2026-12-09T00:00:00Z",
    },
    null,
    signal(),
  );
  assert.deepEqual(page.calls, [row]);
  assert.equal(requests.length, 1, "pagination is explicit");
  for (const kind of ["detail", "transcript", "analysis"] as const)
    await client.read(id, kind, signal());
  assert.deepEqual(
    requests.map((r) => new URL(r.url).pathname),
    [
      "/api/v1/calls",
      `/api/v1/calls/${id}`,
      `/api/v1/calls/${id}/transcript`,
      `/api/v1/calls/${id}/analysis`,
    ],
  );
  for (const { url, init } of requests) {
    assert.equal(
      new URL(requestUrl(url)).origin,
      "https://platform-api.sarj.ai",
    );
    assert.equal(init?.method, "GET");
    assert.equal(init.redirect, "error");
    assert.equal(
      new Headers(init.headers).get("Authorization"),
      "Bearer SYNTHETIC_ORG_A",
    );
    assert.equal(
      new URL(requestUrl(url)).searchParams.has("organization_id"),
      false,
    );
  }
  await client.list({}, page["next_cursor"], signal());
  const lastRequest = requests.at(-1);
  assert.ok(lastRequest);
  assert.equal(
    new URL(lastRequest.url).searchParams.get("cursor"),
    page["next_cursor"],
  );
});

await test("dev and preview reads and dashboard links stay in the selected environment", async (t) => {
  for (const [environment, api, app] of [
    ["dev", "https://voice-api-dev.sarj.ai", "https://dev.platform.sarj.ai"],
    [
      "preview",
      "https://voice-api-preview.sarj.ai",
      "https://preview.platform.sarj.ai",
    ],
  ] as const) {
    const origins: string[] = [];
    const client = new ReadClient(
      "SYNTHETIC",
      async (url) => {
        origins.push(new URL(requestUrl(url)).origin);
        return response({ calls: [row], "next_cursor": null });
      },
      30_000,
      environment,
    );
    await client.list({}, null, signal());
    assert.deepEqual(origins, [api]);
    assert.equal(callLink(id, environment), `${app}/calls?callId=${id}`);
  }
  for (const environment of [
    "https://another.example",
    "toString",
    "__proto__",
  ]) {
    await t.test(environment, async () => {
      assert.throws(
        () =>
          Reflect.construct(ReadClient, [
            "SYNTHETIC",
            fetch,
            30_000,
            environment,
          ]),
        /supported Sarj environment/,
      );
      assert.throws(
        // eslint-disable-next-line @sarj/prefer-typed-reflection -- Exercise invalid values supplied by JavaScript callers outside the typed environment union.
        () => Reflect.apply(callLink, undefined, [id, environment]),
        /supported Sarj environment/,
      );
    });
  }
});

await test("invalid filters, paths and credentials cannot issue a request", async () => {
  let count = 0;
  const client = new ReadClient(
    "SYNTHETIC",
    async () => {
      count++;
      throw new Error("unexpected network");
    },
    30_000,
    "production",
  );
  for (const filters of [
    { status: "invented" },
    { "scenario_id": "../other" },
    { "created_from": "tomorrow" },
    {
      "created_from": "2026-12-08T00:00:00Z",
      "created_to": "2026-12-01T00:00:00Z",
    },
  ] as const)
    await assert.rejects(client.list(filters, null, signal()), ReadError);
  await assert.rejects(client.read("../other", "detail", signal()), ReadError);
  assert.throws(
    () =>
      new ReadClient(
        "bad\r\nAuthorization: OTHER",
        async (...args) => fetch(...args),
        30_000,
        "production",
      ),
    ReadError,
  );
  assert.throws(() => callLink("https://another.example/"), ReadError);
  assert.equal(callLink(id), `https://platform.sarj.ai/calls?callId=${id}`);
  assert.equal(count, 0);
});

await test("remote errors, malformed JSON and transport exceptions do not expose tokens or bodies", async (t) => {
  const secret = "SYNTHETIC_DO_NOT_DISPLAY";
  for (const fetcher of [
    ...[401, 403, 404, 422, 429, 500].map(
      (status) => async () => new Response(secret, { status }),
    ),
    async () => new Response(secret),
    async () =>
      response({ calls: [{ ...row, id: "remote-path" }], "next_cursor": null }),
    async () => {
      throw new Error(secret);
    },
  ]) {
    await t.test(String(fetcher), async () => {
      await assert.rejects(
        new ReadClient(secret, fetcher, 30_000, "production").list(
          {},
          null,
          signal(),
        ),
        (error) =>
          error instanceof ReadError && !error.message.includes(secret),
      );
    });
  }
});

await test("oversized bodies and mismatched call records are refused", async () => {
  await assert.rejects(
    new ReadClient(
      "SYNTHETIC",
      async () => new Response("x".repeat(2 * 1024 * 1024 + 1)),
      30_000,
      "production",
    ).list({}, null, signal()),
    /too large/,
  );
  await assert.rejects(
    new ReadClient(
      "SYNTHETIC",
      async () =>
        response({ "call_id": "00000000-0000-4000-8000-000000000002" }),
      30_000,
      "production",
    ).read(id, "transcript", signal()),
    /different call/,
  );
});

await test("user cancellation and deadline abort the transport without exposing errors", async () => {
  const hanging: typeof fetch = async (_url, init) =>
    new Promise<Response>((_resolve, reject) => {
      if (init?.signal?.aborted) reject(new Error("private transport detail"));
      else
        init?.signal?.addEventListener(
          "abort",
          () => reject(new Error("private transport detail")),
          { once: true },
        );
    });
  const controller = new AbortController();
  const cancelled = new ReadClient(
    "SYNTHETIC",
    hanging,
    30_000,
    "production",
  ).list({}, null, controller.signal);
  controller.abort();
  await assert.rejects(
    cancelled,
    (error) => error instanceof ReadError && error.cancelled,
  );
  const keepAlive = setTimeout(() => controller.abort(), 100);
  try {
    await assert.rejects(
      new ReadClient("SYNTHETIC", hanging, 5, "production").list(
        {},
        null,
        signal(),
      ),
      /deadline/,
    );
  } finally {
    clearTimeout(keepAlive);
  }
});

function requestUrl(input: Parameters<typeof fetch>[0]): string {
  return input instanceof Request ? input.url : input.toString();
}
