import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { createRequire } from "node:module";
import Ajv from "ajv";
import addFormats from "ajv-formats";
const require = createRequire(import.meta.url);
const core = require("../../../packages/connector-core/dist");
const root = new URL("../app/", import.meta.url);
const json = async (file) =>
  JSON.parse(await readFile(new URL(file, root), "utf8"));
const manifest = await json("makecomapp.json");
test("the official Make SDK manifest accepts all component references and has no deployment origin", async () => {
  const schema = JSON.parse(
    await readFile(
      new URL("../schemas/makecomapp.schema.json", import.meta.url),
      "utf8",
    ),
  );
  const ajv = new Ajv({ strict: false, allErrors: true, unicodeRegExp: false });
  addFormats(ajv);
  const validate = ajv.compile(schema);
  assert.ok(validate(manifest), JSON.stringify(validate.errors));
  assert.deepEqual(manifest.origins, []);
  for (const components of Object.values(manifest.components))
    for (const component of Object.values(components))
      for (const file of Object.values(component.codeFiles))
        assert.ok((await readFile(new URL(file, root))).length);
  for (const op of core.operations)
    assert.ok(
      manifest.components.module[op.key],
      `Missing operation ${op.key}`,
    );
});
test("connection auth is a single bounded read and credentials are password-only and sanitized", async () => {
  const connection = manifest.components.connection.sarj;
  const params = await json(connection.codeFiles.params);
  assert.equal(params[0].type, "password");
  const auth = await json(connection.codeFiles.communication);
  assert.equal(auth.url, core.environments.production.api + "/calls");
  assert.deepEqual(auth.qs, { limit: 1 });
  assert.equal(auth.method, "GET");
  assert.ok(auth.log.sanitize.includes("request.headers.authorization"));
  const base = await json("base.iml.json");
  assert.equal(base.baseUrl, core.environments.production.api);
  assert.ok(base.response.error.message.includes("body.error.type"));
  assert.equal(base.response.error["401"].type, "InvalidAccessTokenError");
});
test("report trigger uses report presence and its generation date, not call creation or a non-null outcome", async () => {
  const requests = await json(
    manifest.components.module.report_ready.codeFiles.communication,
  );
  assert.equal(requests[0].qs.limit, 20);
  assert.equal(requests[1].repeat.limit, 20);
  assert.match(requests[1].response.temp.reports, /body\.data\.report != null/);
  assert.equal(
    requests[2].response.trigger.date,
    "{{parseDate(item.report.generated_at)}}",
  );
  assert.equal(requests[2].response.trigger.id, "{{item.id}}");
  const completion = await json(
    manifest.components.module.call_completed.codeFiles.communication,
  );
  for (const status of core.terminalStatuses)
    assert.ok(
      completion.response.iterate.condition.includes('"' + status + '"'),
    );
  assert.equal(
    completion.response.trigger.date,
    "{{parseDate(ifempty(item.ended_at; item.created_at))}}",
  );
  assert.equal(completion.response.iterate.condition.includes("ended_at"), false, "terminal records without an ended time remain eligible");
  assert.ok(completion.pagination.qs.cursor);
});
test("write request paths and fields match the current API, with explicit ambiguous-create handling", async () => {
  for (const op of core.operations.filter((x) => x.method === "POST")) {
    const request = await json(
      manifest.components.module[op.key].codeFiles.communication,
    );
    assert.equal(request.method, "POST");
    assert.equal(
      request.url,
      op.path.replace("{call_id}", "{{encodeURL(parameters.call_id)}}"),
    );
  }
  const create = await json(
    manifest.components.module.place_call.codeFiles.communication,
  );
  assert.equal(create.response.error.type, "RuntimeError");
  assert.match(create.response.error.message, /reconcil|check recent calls/i);
  assert.deepEqual(
    Object.keys(create.body).sort(),
    [
      "scenario_id",
      "phone_number",
      "variables",
      "language",
      "scheduled_at",
    ].sort(),
  );
  const params = await json(
    manifest.components.module.place_call.codeFiles.mappableParams,
  );
  assert.equal(
    params.find((x) => x.name === "scenario_id").options,
    "rpc://listScenarios",
  );
});
test("the universal module confines paths to Sarj and the dropdown has cursor pagination and a limit", async () => {
  const universal = manifest.components.module.api_call;
  assert.equal(universal.moduleType, "universal");
  const params = await json(universal.codeFiles.mappableParams);
  const pattern = new RegExp(
    params.find((x) => x.name === "path").validate.pattern,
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
    pattern.test("/api/v1/calls/" + core.samples.call.id + "/analysis"),
    true,
  );
  const rpc = await json(
    manifest.components.rpc.listScenarios.codeFiles.communication,
  );
  assert.equal(rpc.url, "/scenarios");
  assert.equal(rpc.response.limit, 1000);
  assert.ok(rpc.pagination.qs.cursor);
});

test("official SDK schemas validate generated communication, parameters and interfaces", async () => {
  const ajv = new Ajv({ strict: false, allErrors: true, unicodeRegExp: false });
  addFormats(ajv);
  for (const name of await readdir(new URL("../schemas/", import.meta.url)))
    if (name.endsWith(".json") && name !== "makecomapp.schema.json") {
      const schema = JSON.parse(
        await readFile(new URL("../schemas/" + name, import.meta.url), "utf8"),
      );
      // Upstream uses draft-07 fragment IDs; Ajv 8 requires modern anchors for the same definitions.
      function anchors(value) {
        if (value && typeof value === "object") {
          if (typeof value.$id === "string" && value.$id.startsWith("#"))
            delete value.$id;
          for (const child of Object.values(value)) anchors(child);
        }
      }
      anchors(schema);
      ajv.addSchema(schema, "https://sdk.make.local/" + name);
    }
  const validate = (name, value, file) => {
    const fn = ajv.getSchema("https://sdk.make.local/" + name);
    assert.ok(fn(value), file + ": " + JSON.stringify(fn.errors));
  };
  validate("base.json", await json("base.iml.json"), "base");
  for (const [type, components] of Object.entries(manifest.components))
    for (const component of Object.values(components))
      for (const [kind, file] of Object.entries(component.codeFiles)) {
        if (kind === "communication")
          validate("api.json", await json(file), file);
        if (
          ["params", "staticParams", "mappableParams", "interface"].includes(
            kind,
          )
        )
          validate("parameters.json", await json(file), file);
        if (kind === "epoch") validate("epoch.json", await json(file), file);
      }
});
