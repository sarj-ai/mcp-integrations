const { test } = require("node:test");
const assert = require("node:assert/strict");
const core = require("../dist");
const id = core.samples.call.id;
const other = "00000000-0000-4000-8000-000000000002";
const call = { ...core.samples.call, ended_at: "2026-12-13T10:01:00Z" };
function fake(replies) {
  const requests = [];
  return {
    requests,
    api: new core.SarjClient({
      apiKey: "SYNTHETIC_KEY",
      environment: "dev",
      transport: async (request) => {
        requests.push(request);
        const reply = replies.shift();
        assert.ok(reply, "Unexpected request");
        if (reply instanceof Error) throw reply;
        return reply;
      },
    }),
  };
}
const ok = (data) => ({ status: 200, body: { data } });
test("auth uses the bounded calls read, fixed environment and manual redirects", async () => {
  const { api, requests } = fake([ok({ calls: [], next_cursor: null })]);
  assert.deepEqual(await api.testAuth(), { environment: "dev" });
  assert.equal(
    requests[0].url,
    "https://voice-api-dev.sarj.ai/api/v1/calls?limit=1",
  );
  assert.equal(requests[0].headers.Authorization, "Bearer SYNTHETIC_KEY");
  assert.equal(requests[0].redirect, "manual");
  for (const environment of ["__proto__", "toString", "https://example.com"])
    assert.throws(
      () => new core.SarjClient({ environment, apiKey: "KEY" }),
      /supported/,
    );
});
test("create validates E.164, variables and scheduling without sending invalid inputs", async () => {
  const { api, requests } = fake([ok({ ...core.samples.created })]);
  await api.placeCall({
    scenario_id: other,
    phone_number: "+966512345678",
    variables: { name: "Synthetic" },
  });
  assert.equal(requests.length, 1);
  assert.equal(requests[0].method, "POST");
  assert.deepEqual(JSON.parse(requests[0].body).variables, {
    name: "Synthetic",
  });
  assert.equal(requests[0].headers["Idempotency-Key"], undefined);
  for (const phone_number of ["+9660512345678", "0512345678", "+000000000"])
    assert.throws(
      () => core.createInput({ scenario_id: other, phone_number }),
      /E.164/,
    );
  for (const variables of ["[]", "null", "{"])
    assert.throws(() => core.variables(variables), /JSON object/);
  const now = Date.parse("2026-12-13T10:00:00Z");
  assert.equal(
    core.schedule("2026-12-13T10:10:00Z", now),
    "2026-12-13T10:10:00Z",
  );
  assert.throws(() => core.schedule("2026-12-13T10:09:59Z", now));
  assert.throws(() => core.schedule("2027-01-12T10:00:01Z", now));
  assert.throws(() => core.schedule("2026-12-14T10:00:00", now));
});
test("ambiguous creates stop after one attempt and never expose private server content", async () => {
  for (const reply of [
    new Error("PRIVATE_KEY"),
    {
      status: 503,
      body: { error: { type: "internal_error", message: "PRIVATE_PHONE" } },
    },
    { status: 202, body: { data: {} } },
  ]) {
    const { api, requests } = fake([reply]);
    await assert.rejects(
      api.placeCall({ scenario_id: other, phone_number: "+966512345678" }),
      (e) => e.reconcile && !e.message.includes("PRIVATE"),
    );
    assert.equal(requests.length, 1);
  }
});
test("error mapping uses error.type and request IDs, distinguishes call limits from throttles", async () => {
  for (const [status, type] of [
    [403, "scenario_forbidden"],
    [429, "call_limit_exceeded"],
    [422, "validation_error"],
    [401, "unauthorized"],
  ]) {
    const { api } = fake([
      {
        status,
        body: {
          error: { type, message: "PRIVATE_PHONE" },
          meta: { request_id: id },
        },
      },
    ]);
    await assert.rejects(
      api.testAuth(),
      (e) =>
        e.type === type && e.requestId === id && !e.message.includes("PRIVATE"),
    );
  }
  const { api } = fake([{ status: 429, body: {}, retryAfter: "17" }]);
  await assert.rejects(
    api.testAuth(),
    (e) => e.type === "rate_limited" && e.retryAfter === 17,
  );
});
test("cancel and reschedule preserve exact paths and API body", async () => {
  const { api, requests } = fake([
    ok({ ...core.samples.created, status: "cancelled" }),
    ok({ ...core.samples.created, status: "scheduled" }),
  ]);
  await api.cancelCall(id);
  const scheduled_at = new Date(Date.now() + 3600000).toISOString();
  await api.rescheduleCall(id, { scheduled_at });
  assert.equal(
    requests[0].url,
    `https://voice-api-dev.sarj.ai/api/v1/calls/${id}/cancel`,
  );
  assert.equal(requests[0].body, undefined);
  assert.deepEqual(JSON.parse(requests[1].body), { scheduled_at });
});
test("poll reads multiple pages, dedupes IDs and selects all final statuses", async () => {
  const { api, requests } = fake([
    ok({
      calls: [call, { ...call, id: other, status: "ringing" }],
      next_cursor: "older",
    }),
    ok({
      calls: [call, { ...call, id: other, status: "failed" }],
      next_cursor: null,
    }),
  ]);
  const { items, truncated } = await core.poll(api, "completed");
  assert.equal(items.length, 2);
  assert.equal(truncated, false);
  assert.match(requests[1].url, /cursor=older/);
  assert.equal(items.find((c) => c.id === other).status, "failed");
  assert.equal(core.isFinal({ status: "transferred" }), false);
});
test("report polling waits for report presence, including null outcomes, and retries pending records on later polls", async () => {
  const { api } = fake([
    ok({ calls: [call, { ...call, id: other }], next_cursor: null }),
    ok({ id, report: null }),
    ok({
      id: other,
      report: {
        generated_at: "2026-12-13T10:02:00Z",
        outcome: { status: "unsuccessful" },
      },
    }),
    ok({ calls: [call], next_cursor: null }),
    ok({
      id,
      report: {
        generated_at: "2026-12-13T10:03:00Z",
        outcome: { status: "successful" },
      },
    }),
  ]);
  assert.deepEqual(
    (await core.poll(api, "report")).items.map((c) => c.id),
    [other],
  );
  assert.deepEqual(
    (await core.poll(api, "report")).items.map((c) => c.id),
    [id],
  );
});
test("poll bounds and cursor cycles are visible, cross-call data is rejected", async () => {
  const { api } = fake([ok({ calls: [call], next_cursor: "more" })]);
  assert.equal(
    (await core.poll(api, "completed", { maxPages: 1 })).truncated,
    true,
  );
  const cyclic = fake([
    ok({ calls: [call], next_cursor: "same" }),
    ok({ calls: [call], next_cursor: "same" }),
  ]);
  await assert.rejects(core.poll(cyclic.api, "completed"), /cursor/);
  const mismatch = fake([ok({ id: other })]);
  await assert.rejects(mismatch.api.getCall(id), /different call/);
});
test("persistent dedupe records only emitted IDs and handles repeats in a batch", () => {
  const r = core.dedupe([{ id }, { id: other }, { id: other }], [id]);
  assert.deepEqual(r.items, [{ id: other }]);
  assert.deepEqual(r.seen, [id, other]);
});
test("webhook IDs are stable per event and only documented final event types are accepted", () => {
  const event = {
    event_id: "evt-synthetic",
    call_id: id,
    event_type: "call.ended",
    occurred_at: "2026-12-13T10:01:00Z",
    data: { status: "completed" },
  };
  assert.equal(core.webhookEvent(event).id, event.event_id);
  assert.throws(() =>
    core.webhookEvent({ ...event, event_type: "call.started" }),
  );
  assert.throws(() =>
    core.webhookEvent({ ...event, data: { status: "ringing" } }),
  );
  assert.throws(() => core.webhookEvent({ ...event, event_id: "" }));
});

test("status catalogues match the reviewed OpenAPI contract exactly", () => {
  const { schemas } = require("../contracts/sarj-api.json");
  assert.deepEqual(
    [...core.terminalStatuses].sort(),
    [...schemas.TerminalCallStatus.enum].sort(),
  );
  assert.deepEqual(
    [...core.fields.status.choices].sort(),
    [...schemas.CallStatus.enum].sort(),
  );
});
