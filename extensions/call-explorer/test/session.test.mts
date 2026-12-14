import assert from "node:assert/strict";
import test from "node:test";

import { ReadClient, ReadError, type Environment } from "../src/api.js";
import { Session, SECRET_KEY } from "../src/session.js";

const id = "00000000-0000-4000-8000-000000000001";
const row = {
  id,
  status: "completed",
  "created_at": "2026-12-08T10:00:00Z",
  duration: 42,
  outcome: null,
};
const response = (data: unknown) => Response.json({ data });
class Secrets {
  values = new Map<string, string>();
  async get(key: string) {
    return this.values.get(key);
  }
  async store(key: string, value: string) {
    this.values.set(key, value);
  }
  async delete(key: string) {
    this.values.delete(key);
  }
}

await test("connecting another organization and disconnecting clear all retained call data", async () => {
  const secrets = new Secrets();
  const session = new Session(
    secrets,
    (token) =>
      new ReadClient(
        token,
        async (_url, init) => {
          assert.equal(
            new Headers(init?.headers).get("Authorization"),
            `Bearer ${token}`,
          );
          return response({
            calls: [
              {
                ...row,
                id:
                  token === "ORG_A"
                    ? id
                    : "00000000-0000-4000-8000-000000000002",
              },
            ],
            "next_cursor": null,
          });
        },
        30_000,
        "production",
      ),
  );
  await session.connect("ORG_A");
  await session.list();
  session.documents.set("synthetic-document", "Confidential org A data");
  await session.connect("ORG_B");
  assert.equal(session.documents.size, 0);
  assert.equal(session.page.calls.length, 0);
  const refreshed = await session.list();
  assert.notEqual(refreshed.calls[0]?.id, id);
  await session.disconnect();
  assert.equal(await secrets.get(SECRET_KEY), undefined);
  assert.equal(session.page.calls.length, 0);
  await assert.rejects(session.list(), /Connect/);
});

await test("disconnect cancels a read even when a transport delivers a late response", async () => {
  const secrets = new Secrets();
  await secrets.store(SECRET_KEY, "ORG_A");
  const started = Promise.withResolvers<null>();
  const responseGate = Promise.withResolvers<Response>();
  let transportSignal: AbortSignal | null | undefined;
  const session = new Session(
    secrets,
    (token) =>
      new ReadClient(
        token,
        async (_url, init) => {
          transportSignal = init?.signal;
          started.resolve(null);
          return responseGate.promise;
        },
        30_000,
        "production",
      ),
  );
  const reading = session.list();
  await started.promise;
  await session.disconnect();
  assert.equal(transportSignal?.aborted, true);
  responseGate.resolve(response({ calls: [row], "next_cursor": null }));
  await assert.rejects(
    reading,
    (error: unknown) => error instanceof ReadError && error.cancelled,
  );
  assert.equal(session.page.calls.length, 0);
});

await test("a late first-page response cannot replace a newer filtered result", async () => {
  const secrets = new Secrets();
  await secrets.store(SECRET_KEY, "ORG_A");
  const releases: ((response: Response) => void)[] = [];
  const session = new Session(
    secrets,
    (token) =>
      new ReadClient(
        token,
        async () =>
          new Promise<Response>((resolve) => {
            releases.push(resolve);
          }),
        30_000,
        "production",
      ),
  );
  const first = session.list();
  await new Promise<void>((resolve) => {
    setImmediate(resolve);
  });
  session.filters = { status: "failed" };
  const second = session.list();
  await new Promise<void>((resolve) => {
    setImmediate(resolve);
  });
  assert.ok(releases[1]);
  releases[1](
    response({ calls: [{ ...row, status: "failed" }], "next_cursor": null }),
  );
  await second;
  assert.ok(releases[0]);
  releases[0](response({ calls: [row], "next_cursor": null }));
  await assert.rejects(
    first,
    (error: unknown) => error instanceof ReadError && error.cancelled,
  );
  assert.equal(session.page.calls[0]?.status, "failed");
});

await test("unavailable transcript and analysis are labeled without inventing content", async () => {
  const secrets = new Secrets();
  await secrets.store(SECRET_KEY, "ORG_A");
  const session = new Session(
    secrets,
    (token) =>
      new ReadClient(
        token,
        async (url) =>
          response(
            requestUrl(url).endsWith("/transcript")
              ? { "call_id": id, turns: [] }
              : {
                  "call_id": id,
                  outcome: null,
                  "agent_outcome": null,
                  "caller_experience": null,
                  "collected_data": null,
                  flags: [],
                },
          ),
        30_000,
        "production",
      ),
  );
  assert.match(
    await session.read(row, "transcript"),
    /No transcript is available/,
  );
  assert.match(await session.read(row, "analysis"), /No analysis is available/);
});

await test("disconnect during a credential save wins after the delayed save completes", async () => {
  const started = Promise.withResolvers<null>();
  const saveGate = Promise.withResolvers<null>();
  class DelayedSecrets extends Secrets {
    override async store(key: string, value: string): Promise<void> {
      started.resolve(null);
      await saveGate.promise;
      await super.store(key, value);
    }
  }
  const secrets = new DelayedSecrets();
  const session = new Session(
    secrets,
    (token) =>
      new ReadClient(
        token,
        async () => response({ calls: [], "next_cursor": null }),
        30_000,
        "production",
      ),
  );
  const connecting = session.connect("ORG_A");
  const cancelled = assert.rejects(
    connecting,
    (error: unknown) => error instanceof ReadError && error.cancelled,
  );
  await started.promise;
  const disconnecting = session.disconnect();
  saveGate.resolve(null);
  await Promise.all([cancelled, disconnecting]);
  assert.equal(await secrets.get(SECRET_KEY), undefined);
  assert.equal(session.page.calls.length, 0);
});

await test("own secret events preserve the active view and another window's key clears it", async () => {
  const secrets = new Secrets();
  const session = new Session(
    secrets,
    (token) =>
      new ReadClient(
        token,
        async () => response({ calls: [row], "next_cursor": null }),
        30_000,
        "production",
      ),
  );
  await session.connect("ORG_A");
  await session.list();
  session.documents.set("synthetic-document", "Org A data");
  assert.equal(await session.secretChanged(), false);
  assert.equal(session.documents.size, 1);
  await secrets.store(SECRET_KEY, "ORG_B");
  assert.equal(await session.secretChanged(), true);
  assert.equal(session.page.calls.length, 0);
  assert.equal(session.documents.size, 0);
});

await test("a rejected replacement key leaves the previous organization's credential removed", async () => {
  const secrets = new Secrets();
  await secrets.store(SECRET_KEY, "ORG_A");
  const session = new Session(
    secrets,
    (token) =>
      new ReadClient(
        token,
        async () => new Response("rejected", { status: 401 }),
        30_000,
        "production",
      ),
  );
  await assert.rejects(session.connect("BAD_KEY"), /rejected/);
  assert.equal(await secrets.get(SECRET_KEY), undefined);
});

await test("a connection restores its paired environment and legacy keys stay on production", async () => {
  const secrets = new Secrets();
  const reads: { token: string; environment: Environment }[] = [];
  const client = (token: string, environment: Environment) =>
    new ReadClient(
      token,
      async () => {
        reads.push({ token, environment });
        return response({ calls: [row], "next_cursor": null });
      },
      30_000,
      environment,
    );
  await secrets.store(SECRET_KEY, "LEGACY_PROD");
  const session = new Session(secrets, client);
  await session.list();
  assert.deepEqual(reads.at(-1), {
    token: "LEGACY_PROD",
    environment: "production",
  });
  session.documents.set("old", "old data");
  await session.connect("DEV_KEY", "dev");
  assert.equal(session.documents.size, 0);
  assert.equal(await session.secretChanged(), false);
  const restored = new Session(secrets, client);
  await restored.list();
  assert.equal(restored.environment, "dev");
  assert.deepEqual(reads.at(-1), { token: "DEV_KEY", environment: "dev" });
  await restored.connect("PREVIEW_KEY", "preview");
  await restored.list();
  assert.deepEqual(reads.at(-1), {
    token: "PREVIEW_KEY",
    environment: "preview",
  });
  const count = reads.length;
  await secrets.store(
    SECRET_KEY,
    JSON.stringify({
      token: "DO_NOT_SEND",
      environment: "https://another.example",
    }),
  );
  await restored.secretChanged();
  await assert.rejects(restored.list(), /Reconnect/);
  assert.equal(reads.length, count);
  await restored.disconnect();
  assert.equal(await secrets.get(SECRET_KEY), undefined);
});

function requestUrl(input: Parameters<typeof fetch>[0]): string {
  return input instanceof Request ? input.url : input.toString();
}
