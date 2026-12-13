const assert = require("node:assert/strict");
const test = require("node:test");
const nock = require("nock");
const platform = require("zapier-platform-core");
const app = require("../index");
const run = platform.createAppTester(app);
const id = "00000000-0000-4000-8000-000000000001";
const call = {
  id,
  created_at: "2026-12-09T10:00:00Z",
  status: "queued",
  duration: null,
  outcome: null,
};
const bundle = (environment = "dev", inputData = {}) => ({
  authData: { apiKey: "SYNTHETIC_CALLS_READ", environment },
  inputData,
});

test.before(() => nock.disableNetConnect());
test.afterEach(() => {
  assert.equal(nock.isDone(), true, "Expected HTTP requests were made");
  nock.cleanAll();
});
test.after(() => nock.enableNetConnect());

test("the native authentication test returns no call payload or key", async () => {
  nock("https://voice-api-dev.sarj.ai", {
    reqheaders: { authorization: "Bearer SYNTHETIC_CALLS_READ" },
  })
    .get("/api/v1/calls")
    .query({ limit: 1 })
    .reply(200, { data: { calls: [call] } });
  assert.deepEqual(await run(app.authentication.test, bundle()), {
    environment: "dev",
  });
  assert.equal(
    app.authentication.fields.find((field) => field.key === "apiKey").type,
    "password",
  );
});

test("polls only the selected environment and exports bounded metadata in reverse creation order", async () => {
  for (const [environment, host, dashboard] of [
    ["production", "https://platform-api.sarj.ai", "https://platform.sarj.ai"],
    ["dev", "https://voice-api-dev.sarj.ai", "https://dev.platform.sarj.ai"],
    [
      "preview",
      "https://voice-api-preview.sarj.ai",
      "https://preview.platform.sarj.ai",
    ],
  ]) {
    nock(host, { reqheaders: { authorization: "Bearer SYNTHETIC_CALLS_READ" } })
      .get("/api/v1/calls")
      .query({ limit: 100 })
      .reply(200, {
        data: {
          calls: [
            { ...call, customer_phone: "NOT_FOR_TRIGGER" },
            {
              ...call,
              id: "00000000-0000-4000-8000-000000000002",
              created_at: "2026-12-09T11:00:00Z",
            },
          ],
          next_cursor: "older-page",
        },
      });
    const result = await run(
      app.triggers.new_call.operation.perform,
      bundle(environment),
    );
    assert.equal(result[0].created_at, "2026-12-09T11:00:00Z");
    assert.equal(result[1].call_url, `${dashboard}/calls?callId=${id}`);
    assert.equal(result[1].status, "queued");
    assert.equal(JSON.stringify(result).includes("NOT_FOR_TRIGGER"), false);
    assert.equal(Object.keys(result[1]).length, 6);
  }
});

test("three native searches read the selected call and preserve pending data", async () => {
  for (const [key, suffix, data] of [
    ["call", "", { id, status: "completed", report: null }],
    ["transcript", "/transcript", { call_id: id, turns: [] }],
    ["analysis", "/analysis", { call_id: id, outcome: null, flags: [] }],
  ]) {
    nock("https://voice-api-dev.sarj.ai")
      .get(`/api/v1/calls/${id}${suffix}`)
      .reply(200, { data });
    assert.deepEqual(
      await run(
        app.searches[key].operation.perform,
        bundle("dev", { call_id: id }),
      ),
      [{ ...data, id }],
    );
  }
});

test("a missing call produces an empty search result", async () => {
  nock("https://voice-api-dev.sarj.ai")
    .get(`/api/v1/calls/${id}`)
    .reply(404, { detail: "not found" });
  assert.deepEqual(
    await run(
      app.searches.call.operation.perform,
      bundle("dev", { call_id: id }),
    ),
    [],
  );
});

test("invalid call IDs and unsupported environments never send credentials", async () => {
  for (const call_id of ["../other", "https://another.example/", ""]) {
    await assert.rejects(
      run(app.searches.call.operation.perform, bundle("dev", { call_id })),
      /UUID/,
    );
  }
  for (const environment of [
    "https://another.example",
    "__proto__",
    "toString",
  ]) {
    await assert.rejects(
      run(app.authentication.test, bundle(environment)),
      /supported Sarj environment/,
    );
  }
});

test("authentication, authorization, throttling and server errors remain failures without exposing bodies", async () => {
  for (const status of [401, 403, 429, 500]) {
    nock("https://voice-api-dev.sarj.ai")
      .get("/api/v1/calls")
      .query({ limit: 1 })
      .reply(status, "PRIVATE_RESPONSE_CONTENT");
    await assert.rejects(
      run(app.authentication.test, bundle()),
      (error) =>
        !error.message.includes("PRIVATE_RESPONSE_CONTENT") &&
        !error.message.includes("SYNTHETIC_CALLS_READ"),
    );
  }
});

test("redirect responses cannot forward credentials to another host", async () => {
  nock("https://voice-api-dev.sarj.ai")
    .get("/api/v1/calls")
    .query({ limit: 1 })
    .reply(302, "", { Location: "https://another.example/collect" });
  await assert.rejects(
    run(app.authentication.test, bundle()),
    /could not complete/,
  );
});

test("malformed lists and a mismatched call are refused", async () => {
  nock("https://voice-api-dev.sarj.ai")
    .get("/api/v1/calls")
    .query({ limit: 100 })
    .reply(200, {
      data: { calls: [{ id: "../other", created_at: call.created_at }] },
    });
  await assert.rejects(
    run(app.triggers.new_call.operation.perform, bundle()),
    /UUID|unexpected/,
  );
  nock("https://voice-api-dev.sarj.ai")
    .get(`/api/v1/calls/${id}`)
    .reply(200, { data: { id: "different" } });
  await assert.rejects(
    run(app.searches.call.operation.perform, bundle("dev", { call_id: id })),
    /different call/,
  );
});

test("completion and report triggers distinguish creation from final status and report presence", async () => {
  const final = { ...call, status: "completed", outcome: null };
  for (const trigger of ["call_completed", "report_ready"]) {
    nock("https://voice-api-dev.sarj.ai")
      .get("/api/v1/calls")
      .query({ limit: 100 })
      .reply(200, { data: { calls: [call, final], next_cursor: null } });
    if (trigger === "report_ready")
      nock("https://voice-api-dev.sarj.ai")
        .get(`/api/v1/calls/${id}`)
        .reply(200, { data: { id, report: null } });
    const result = await run(app.triggers[trigger].operation.perform, bundle());
    assert.equal(result.length, trigger === "call_completed" ? 1 : 0);
  }
});

test("all write actions send the shared API inputs and preserve booking responses", async () => {
  const scenario_id = "00000000-0000-4000-8000-000000000002";
  const scheduled_at = new Date(Date.now() + 3600000).toISOString();
  const created = {
    id,
    scenario_id,
    phone_number: "+966512345678",
    status: "scheduled",
    created_at: call.created_at,
    scheduled_at,
    booking_outcome: "kept_existing",
  };
  nock("https://voice-api-dev.sarj.ai")
    .post("/api/v1/calls", {
      scenario_id,
      phone_number: created.phone_number,
      variables: { name: "Synthetic" },
      scheduled_at,
    })
    .reply(202, { data: created });
  assert.deepEqual(
    await run(
      app.creates.place_call.operation.perform,
      bundle("dev", {
        scenario_id,
        phone_number: created.phone_number,
        variables: '{"name":"Synthetic"}',
        scheduled_at,
      }),
    ),
    created,
  );
  nock("https://voice-api-dev.sarj.ai")
    .post(`/api/v1/calls/${id}/cancel`)
    .reply(200, { data: { ...created, status: "cancelled" } });
  assert.equal(
    (
      await run(
        app.creates.cancel_call.operation.perform,
        bundle("dev", { call_id: id }),
      )
    ).status,
    "cancelled",
  );
  nock("https://voice-api-dev.sarj.ai")
    .post(`/api/v1/calls/${id}/reschedule`, { scheduled_at })
    .reply(200, { data: created });
  assert.equal(
    (
      await run(
        app.creates.reschedule_call.operation.perform,
        bundle("dev", { call_id: id, scheduled_at }),
      )
    ).id,
    id,
  );
});

test("an ambiguous create is not converted into a retry or successful empty result", async () => {
  nock("https://voice-api-dev.sarj.ai")
    .post("/api/v1/calls")
    .reply(503, {
      error: { type: "internal_error", message: "PRIVATE_RESPONSE_CONTENT" },
    });
  await assert.rejects(
    run(
      app.creates.place_call.operation.perform,
      bundle("dev", { scenario_id: id, phone_number: "+966512345678" }),
    ),
    (e) =>
      /reconcile/i.test(e.message) && !e.message.includes("PRIVATE_RESPONSE"),
  );
});

test("find calls preserves cursor for the next page and scenario dropdown paginates", async () => {
  nock("https://voice-api-dev.sarj.ai")
    .get("/api/v1/calls")
    .query({ limit: 5, status: "completed", cursor: "next" })
    .reply(200, { data: { calls: [call], next_cursor: "last" } });
  const result = await run(
    app.searches.find_calls.operation.perform,
    bundle("dev", { limit: 5, status: "completed", cursor: "next" }),
  );
  assert.equal(result[0].next_cursor, "last");
  nock("https://voice-api-dev.sarj.ai")
    .get("/api/v1/scenarios")
    .query({ limit: 100 })
    .reply(200, {
      data: { scenarios: [{ id, name: "Synthetic" }], next_cursor: "page2" },
    });
  nock("https://voice-api-dev.sarj.ai")
    .get("/api/v1/scenarios")
    .query({ limit: 100, cursor: "page2" })
    .reply(200, { data: { scenarios: [], next_cursor: null } });
  assert.deepEqual(
    await run(app.triggers.scenarios.operation.perform, bundle()),
    [{ id, name: "Synthetic" }],
  );
});
