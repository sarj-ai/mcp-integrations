import assert from "node:assert/strict";
import test from "node:test";

import nock from "nock";
import * as platform from "zapier-platform-core";
import { z } from "zod";

import appModule from "../index.cjs";
const app = appModule.default;
const testApp = platform.createAppTester(app);
const ResultArraySchema = z.array(z.record(z.string(), z.unknown()));
const ResultObjectSchema = z.looseObject({
  id: z.string().optional(),
  status: z.string().optional(),
});
const run = testApp;
function definition(group: typeof app.triggers, key: string) {
  const value = group[key];
  assert.ok(value);
  return value;
}

const id = "00000000-0000-4000-8000-000000000001";
const call = {
  id,
  "created_at": "2026-12-09T10:00:00Z",
  status: "queued",
  duration: null,
  outcome: null,
};
const bundle = ({
  environment = "production",
  inputData = {},
}: { environment?: string; inputData?: Record<string, unknown> } = {}) => ({
  authData: {
    apiKey: "SYNTHETIC_CALLS_READ",
    connectionName: "Synthetic organization",
    environment,
  },
  inputData,
});

test.before(() => nock.disableNetConnect());
test.afterEach(() => {
  assert.equal(nock.isDone(), true, "Expected HTTP requests were made");
  nock.cleanAll();
});
test.after(() => nock.enableNetConnect());

await test("public connections use production without requesting an environment or exposing a key in the label", async () => {
  assert.deepEqual(
    app.authentication.fields.map((field) => field.key),
    ["connectionName", "apiKey"],
  );
  assert.equal(app.authentication.connectionLabel, "{{connectionName}}");
  nock("https://platform-api.sarj.ai")
    .get("/api/v1/calls")
    .query({ limit: 1 })
    .reply(200, { data: { calls: [] } });
  assert.deepEqual(
    await run(app.authentication.test, {
      authData: {
        apiKey: "SYNTHETIC_CALLS_READ",
        connectionName: "Synthetic organization",
      },
      inputData: {},
    }),
    { environment: "production" },
  );
});

await test("private Dev and Preview connections cannot be reused for public reads or writes", async (t) => {
  for (const environment of ["dev", "preview"]) {
    await t.test(`${environment} reads`, async () => {
      await assert.rejects(
        run(
          definition(app.searches, "call").operation.perform,
          bundle({ environment, inputData: { "call_id": id } }),
        ),
        /supported Sarj environment/,
      );
    });
    await t.test(`${environment} writes`, async () => {
      await assert.rejects(
        run(
          definition(app.creates, "place_call").operation.perform,
          bundle({ environment, inputData: {} }),
        ),
        /supported Sarj environment/,
      );
    });
  }
});

await test("the native authentication test returns no call payload or key", async () => {
  nock("https://platform-api.sarj.ai", {
    reqheaders: { authorization: "Bearer SYNTHETIC_CALLS_READ" },
  })
    .get("/api/v1/calls")
    .query({ limit: 1 })
    .reply(200, { data: { calls: [call] } });
  assert.deepEqual(await run(app.authentication.test, bundle()), {
    environment: "production",
  });
  assert.equal(
    app.authentication.fields.find((field) => field.key === "apiKey")?.type,
    "password",
  );
});

await test("polls only the selected environment and exports bounded metadata in reverse creation order", async (t) => {
  for (const [environment, host, dashboard] of [
    ["production", "https://platform-api.sarj.ai", "https://platform.sarj.ai"],
  ] as const) {
    await t.test(`case ${environment}`, async () => {
      nock(host, {
        reqheaders: { authorization: "Bearer SYNTHETIC_CALLS_READ" },
      })
        .get("/api/v1/calls")
        .query({ limit: 100 })
        .reply(200, {
          data: {
            calls: [
              { ...call, "customer_phone": "NOT_FOR_TRIGGER" },
              {
                ...call,
                id: "00000000-0000-4000-8000-000000000002",
                "created_at": "2026-12-09T11:00:00Z",
              },
            ],
            "next_cursor": "older-page",
          },
        });
      const result = ResultArraySchema.parse(
        await run(
          definition(app.triggers, "new_call").operation.perform,
          bundle({ environment }),
        ),
      );
      assert.equal(result[0]?.["created_at"], "2026-12-09T11:00:00Z");
      assert.equal(result[1]?.["call_url"], `${dashboard}/calls?callId=${id}`);
      assert.equal(result[1]["status"], "queued");
      assert.equal(JSON.stringify(result).includes("NOT_FOR_TRIGGER"), false);
      assert.equal(Object.keys(result[1]).length, 6);
    });
  }
});

await test("three native searches read the selected call and preserve pending data", async (t) => {
  for (const [key, suffix, data] of [
    ["call", "", { id, status: "completed", report: null }],
    ["transcript", "/transcript", { "call_id": id, turns: [] }],
    ["analysis", "/analysis", { "call_id": id, outcome: null, flags: [] }],
  ] as const) {
    await t.test(`case ${key}`, async () => {
      nock("https://platform-api.sarj.ai")
        .get(`/api/v1/calls/${id}${suffix}`)
        .reply(200, { data });
      assert.deepEqual(
        await run(
          definition(app.searches, key).operation.perform,
          bundle({ inputData: { "call_id": id } }),
        ),
        [{ ...data, id }],
      );
    });
  }
});

await test("a missing call produces an empty search result", async () => {
  nock("https://platform-api.sarj.ai")
    .get(`/api/v1/calls/${id}`)
    .reply(404, { detail: "not found" });
  assert.deepEqual(
    await run(
      definition(app.searches, "call").operation.perform,
      bundle({ inputData: { "call_id": id } }),
    ),
    [],
  );
});

await test("invalid call IDs and unsupported environments never send credentials", async (t) => {
  for (const callIdValue of ["../other", "https://another.example/", ""]) {
    await t.test(callIdValue, async () => {
      await assert.rejects(
        run(
          definition(app.searches, "call").operation.perform,
          bundle({ inputData: { "call_id": callIdValue } }),
        ),
        /UUID/,
      );
    });
  }
  for (const environment of [
    "dev",
    "preview",
    "https://another.example",
    "__proto__",
    "toString",
  ] as const) {
    await t.test(`case ${environment}`, async () => {
      await assert.rejects(
        run(app.authentication.test, bundle({ environment })),
        /supported Sarj environment/,
      );
    });
  }
});

await test("authentication, authorization, throttling and server errors remain failures without exposing bodies", async (t) => {
  for (const status of [401, 403, 429, 500]) {
    await t.test(String(status), async () => {
      nock("https://platform-api.sarj.ai")
        .get("/api/v1/calls")
        .query({ limit: 1 })
        .reply(status, "PRIVATE_RESPONSE_CONTENT");
      await assert.rejects(
        run(app.authentication.test, bundle()),
        (error: unknown) =>
          error instanceof Error &&
          !error.message.includes("PRIVATE_RESPONSE_CONTENT") &&
          !error.message.includes("SYNTHETIC_CALLS_READ"),
      );
    });
  }
});

await test("redirect responses cannot forward credentials to another host", async () => {
  nock("https://platform-api.sarj.ai")
    .get("/api/v1/calls")
    .query({ limit: 1 })
    .reply(302, "", { Location: "https://another.example/collect" });
  await assert.rejects(
    run(app.authentication.test, bundle()),
    /could not complete/,
  );
});

await test("malformed lists and a mismatched call are refused", async () => {
  nock("https://platform-api.sarj.ai")
    .get("/api/v1/calls")
    .query({ limit: 100 })
    .reply(200, {
      data: { calls: [{ id: "../other", "created_at": call["created_at"] }] },
    });
  await assert.rejects(
    run(definition(app.triggers, "new_call").operation.perform, bundle()),
    /UUID|unexpected/,
  );
  nock("https://platform-api.sarj.ai")
    .get(`/api/v1/calls/${id}`)
    .reply(200, { data: { id: "different" } });
  await assert.rejects(
    run(
      definition(app.searches, "call").operation.perform,
      bundle({ inputData: { "call_id": id } }),
    ),
    /different call/,
  );
});

await test("completion and report triggers distinguish creation from final status and report presence", async () => {
  const final = { ...call, status: "completed", outcome: null };
  for (const trigger of ["call_completed", "report_ready"]) {
    nock("https://platform-api.sarj.ai")
      .get("/api/v1/calls")
      .query({ limit: 100 })
      .reply(200, { data: { calls: [call, final], "next_cursor": null } });
    if (trigger === "report_ready")
      nock("https://platform-api.sarj.ai")
        .get(`/api/v1/calls/${id}`)
        .reply(200, { data: { id, report: null } });
    const result = ResultArraySchema.parse(
      await run(definition(app.triggers, trigger).operation.perform, bundle()),
    );
    assert.equal(result.length, trigger === "call_completed" ? 1 : 0);
  }
});

await test("all write actions send the shared API inputs and preserve booking responses", async () => {
  const scenarioId = "00000000-0000-4000-8000-000000000002";
  const scheduledAt = new Date(Date.now() + 3_600_000).toISOString();
  const created = {
    id,
    "scenario_id": scenarioId,
    "phone_number": "+966512345678",
    status: "scheduled",
    "created_at": call["created_at"],
    "scheduled_at": scheduledAt,
    "booking_outcome": "kept_existing",
  };
  nock("https://platform-api.sarj.ai")
    .post("/api/v1/calls", {
      "scenario_id": scenarioId,
      "phone_number": created["phone_number"],
      variables: { name: "Synthetic" },
      "scheduled_at": scheduledAt,
    })
    .reply(202, { data: created });
  assert.deepEqual(
    await run(
      definition(app.creates, "place_call").operation.perform,
      bundle({
        inputData: {
          "scenario_id": scenarioId,
          "phone_number": created["phone_number"],
          variables: '{"name":"Synthetic"}',
          "scheduled_at": scheduledAt,
        },
      }),
    ),
    created,
  );
  nock("https://platform-api.sarj.ai")
    .post(`/api/v1/calls/${id}/cancel`)
    .reply(200, { data: { ...created, status: "cancelled" } });
  assert.equal(
    ResultObjectSchema.parse(
      await run(
        definition(app.creates, "cancel_call").operation.perform,
        bundle({ inputData: { "call_id": id } }),
      ),
    ).status,
    "cancelled",
  );
  nock("https://platform-api.sarj.ai")
    .post(`/api/v1/calls/${id}/reschedule`, { "scheduled_at": scheduledAt })
    .reply(200, { data: created });
  assert.equal(
    ResultObjectSchema.parse(
      await run(
        definition(app.creates, "reschedule_call").operation.perform,
        bundle({
          inputData: { "call_id": id, "scheduled_at": scheduledAt },
        }),
      ),
    ).id,
    id,
  );
});

await test("an ambiguous create is not converted into a retry or successful empty result", async () => {
  nock("https://platform-api.sarj.ai")
    .post("/api/v1/calls")
    .reply(503, {
      error: { type: "internal_error", message: "PRIVATE_RESPONSE_CONTENT" },
    });
  await assert.rejects(
    run(
      definition(app.creates, "place_call").operation.perform,
      bundle({
        inputData: { "scenario_id": id, "phone_number": "+966512345678" },
      }),
    ),
    (e: unknown) =>
      e instanceof Error &&
      /reconcile/i.test(e.message) &&
      !e.message.includes("PRIVATE_RESPONSE"),
  );
});

await test("find calls preserves cursor for the next page and scenario dropdown paginates", async () => {
  nock("https://platform-api.sarj.ai")
    .get("/api/v1/calls")
    .query({ limit: 5, status: "completed", cursor: "next" })
    .reply(200, { data: { calls: [call], "next_cursor": "last" } });
  const result = ResultArraySchema.parse(
    await run(
      definition(app.searches, "find_calls").operation.perform,
      bundle({
        inputData: { limit: 5, status: "completed", cursor: "next" },
      }),
    ),
  );
  assert.equal(result[0]?.["next_cursor"], "last");
  nock("https://platform-api.sarj.ai")
    .get("/api/v1/scenarios")
    .query({ limit: 100 })
    .reply(200, {
      data: { scenarios: [{ id, name: "Synthetic" }], "next_cursor": "page2" },
    });
  nock("https://platform-api.sarj.ai")
    .get("/api/v1/scenarios")
    .query({ limit: 100, cursor: "page2" })
    .reply(200, { data: { scenarios: [], "next_cursor": null } });
  assert.deepEqual(
    await run(
      definition(app.triggers, "scenarios").operation.perform,
      bundle(),
    ),
    [{ id, name: "Synthetic" }],
  );
});
