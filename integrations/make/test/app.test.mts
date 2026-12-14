const componentSchemaNames: ReadonlyMap<string, string> = new Map([
  ["communication", "api.json"],
  ["params", "parameters.json"],
  ["staticParams", "parameters.json"],
  ["mappableParams", "parameters.json"],
  ["interface", "parameters.json"],
  ["epoch", "epoch.json"],
]);
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { test } from "node:test";

import { Ajv } from "ajv";
import addFormats from "ajv-formats";
import { z } from "zod";

import * as core from "../../../packages/connector-core/dist/index.js";

const root = new URL("../app/", import.meta.url);
const RecordSchema = z.record(z.string(), z.unknown());
const ArraySchema = z.array(z.unknown());
const TextSchema = z.string();
const ComponentSchema = z.looseObject({
  codeFiles: z.record(z.string(), z.string()),
});
const ManifestSchema = z.looseObject({
  origins: z.array(z.unknown()),
  components: z.record(z.string(), z.record(z.string(), ComponentSchema)),
});
const json = async (file: string | undefined): Promise<unknown> => {
  if (file === undefined) throw new Error("Missing Make component filename.");
  return JSON.parse(await readFile(new URL(file, root), "utf8"));
};
const manifest = ManifestSchema.parse(await json("makecomapp.json"));
function at(value: unknown, ...path: (string | number)[]): unknown {
  return path.reduce<unknown>(
    (current, key) =>
      Number.isSafeInteger(key)
        ? ArraySchema.parse(current)[Number(key)]
        : RecordSchema.parse(current)[String(key)],
    value,
  );
}
const text = (value: unknown, ...path: (string | number)[]) =>
  TextSchema.parse(at(value, ...path));
function component(kind: string, name: string) {
  const result = manifest.components[kind]?.[name];
  assert.ok(result);
  return result;
}
async function communication(name: string) {
  return json(component("module", name).codeFiles["communication"]);
}
function normalizeAnchors(value: unknown): unknown {
  const array = ArraySchema.safeParse(value);
  if (array.success) return array.data.map(normalizeAnchors);
  const record = RecordSchema.safeParse(value);
  if (!record.success) return value;
  return Object.fromEntries(
    Object.entries(record.data)
      .filter(
        ([key, child]) =>
          !(
            key === "$id" &&
            TextSchema.safeParse(child).success &&
            TextSchema.parse(child).startsWith("#")
          ),
      )
      .map(([key, child]) => [key, normalizeAnchors(child)]),
  );
}

await test("the official Make SDK manifest accepts all component references and has no deployment origin", async () => {
  const schema: unknown = JSON.parse(
    await readFile(
      new URL("../schemas/makecomapp.schema.json", import.meta.url),
      "utf8",
    ),
  );
  const ajv = new Ajv({ strict: false, allErrors: true, unicodeRegExp: false });
  addFormats.default(ajv);
  const validate = ajv.compile(RecordSchema.parse(schema));
  assert.ok(validate(manifest), JSON.stringify(validate.errors));
  assert.deepEqual(manifest.origins, []);
  for (const group of Object.values(manifest.components)) {
    for (const item of Object.values(group)) {
      for (const file of Object.values(item.codeFiles)) {
        const contents = await readFile(new URL(file, root));
        assert.ok(contents.length > 0);
      }
    }
  }
  for (const op of core.operations)
    assert.ok(
      manifest.components["module"]?.[op.key],
      `Missing operation ${op.key}`,
    );
});

await test("connection auth is a single bounded read and credentials are password-only and sanitized", async () => {
  const connection = component("connection", "sarj");
  const params = await json(connection.codeFiles["params"]);
  assert.equal(at(params, 0, "type"), "password");
  const auth = await json(connection.codeFiles["communication"]);
  assert.equal(at(auth, "url"), `${core.environments.production.api}/calls`);
  assert.deepEqual(at(auth, "qs"), { limit: 1 });
  assert.equal(at(auth, "method"), "GET");
  assert.ok(
    ArraySchema.parse(at(auth, "log", "sanitize")).includes(
      "request.headers.authorization",
    ),
  );
  const base = await json("base.iml.json");
  assert.equal(at(base, "baseUrl"), core.environments.production.api);
  assert.ok(
    text(base, "response", "error", "message").includes("body.error.type"),
  );
  assert.equal(
    at(base, "response", "error", "401", "type"),
    "InvalidAccessTokenError",
  );
});

await test("report trigger uses report presence and its generation date, not call creation or an outcome", async () => {
  const requests = await communication("report_ready");
  assert.equal(at(requests, 0, "qs", "limit"), 20);
  assert.equal(at(requests, 1, "repeat", "limit"), 20);
  assert.match(
    text(requests, 1, "response", "temp", "reports"),
    /body\.data\.report != null/,
  );
  assert.equal(
    at(requests, 2, "response", "trigger", "date"),
    "{{parseDate(item.report.generated_at)}}",
  );
  assert.equal(at(requests, 2, "response", "trigger", "id"), "{{item.id}}");
  const completion = await communication("call_completed");
  for (const status of core.terminalStatuses)
    assert.ok(
      text(completion, "response", "iterate", "condition").includes(
        `"${status}"`,
      ),
    );
  assert.equal(
    at(completion, "response", "trigger", "date"),
    "{{parseDate(ifempty(item.ended_at; item.created_at))}}",
  );
  assert.equal(
    text(completion, "response", "iterate", "condition").includes("ended_at"),
    false,
  );
  assert.notEqual(at(completion, "pagination", "qs", "cursor"), undefined);
});

await test("write request paths and fields match the API, with explicit ambiguous-create handling", async () => {
  for (const op of core.operations) {
    if (op.method !== "POST") continue;
    const request = await communication(op.key);
    assert.equal(at(request, "method"), "POST");
    assert.equal(
      at(request, "url"),
      op.path.replace("{call_id}", "{{encodeURL(parameters.call_id)}}"),
    );
  }
  const create = await communication("place_call");
  assert.equal(at(create, "response", "error", "type"), "RuntimeError");
  assert.match(
    text(create, "response", "error", "message"),
    /reconcil|check recent calls/i,
  );
  assert.deepEqual(
    Object.keys(RecordSchema.parse(at(create, "body"))).toSorted(),
    [
      "scenario_id",
      "phone_number",
      "variables",
      "language",
      "scheduled_at",
    ].toSorted(),
  );
  const params = ArraySchema.parse(
    await json(component("module", "place_call").codeFiles["mappableParams"]),
  );
  assert.equal(
    at(
      params.find((item) => at(item, "name") === "scenario_id"),
      "options",
    ),
    "rpc://listScenarios",
  );
});

await test("the universal module confines paths to Sarj and the dropdown has bounded cursor pagination", async () => {
  const universal = component("module", "api_call");
  assert.equal(universal["moduleType"], "universal");
  const params = ArraySchema.parse(
    await json(universal.codeFiles["mappableParams"]),
  );
  const pattern = new RegExp(
    text(
      params.find((item) => at(item, "name") === "path"),
      "validate",
      "pattern",
    ),
  );
  for (const input of [
    "https://other.example",
    "../calls",
    "/calls",
    "calls?token=x",
    "%2e%2e/calls",
  ])
    assert.equal(pattern.test(input), false);
  assert.equal(
    pattern.test(`/api/v1/calls/${core.samples.call.id}/analysis`),
    true,
  );
  const rpc = await json(
    component("rpc", "listScenarios").codeFiles["communication"],
  );
  assert.equal(at(rpc, "url"), "/scenarios");
  assert.equal(at(rpc, "response", "limit"), 1000);
  assert.notEqual(at(rpc, "pagination", "qs", "cursor"), undefined);
});

await test("official SDK schemas validate generated communication, parameters and interfaces", async () => {
  const ajv = new Ajv({ strict: false, allErrors: true, unicodeRegExp: false });
  addFormats.default(ajv);
  for (const name of await readdir(new URL("../schemas/", import.meta.url))) {
    if (name.endsWith(".json") && name !== "makecomapp.schema.json") {
      const schema: unknown = JSON.parse(
        await readFile(new URL(`../schemas/${name}`, import.meta.url), "utf8"),
      );
      ajv.addSchema(
        RecordSchema.parse(normalizeAnchors(schema)),
        `https://sdk.make.local/${name}`,
      );
    }
  }
  const validate = (name: string, value: unknown, file: string) => {
    const fn = ajv.getSchema(`https://sdk.make.local/${name}`);
    assert.ok(fn);
    assert.ok(fn(value) === true, `${file}: ${JSON.stringify(fn.errors)}`);
  };
  validate("base.json", await json("base.iml.json"), "base");
  for (const group of Object.values(manifest.components)) {
    for (const item of Object.values(group)) {
      for (const [kind, file] of Object.entries(item.codeFiles)) {
        const schemaName = componentSchemaNames.get(kind);
        if (schemaName !== undefined)
          validate(schemaName, await json(file), file);
      }
    }
  }
});
