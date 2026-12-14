import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import nock from "nock";
import type { Bundle, ZObject, createAppTester } from "zapier-platform-core";
import { z } from "zod";

const PerformSchema = z.custom<
  (z: ZObject, bundle: Bundle) => Promise<unknown>
>((value) => typeof value === "function");
const NativeAppSchema = z.looseObject({
  version: z.string(),
  authentication: z.looseObject({
    test: PerformSchema,
    fields: z.array(z.looseObject({ key: z.string(), type: z.string() })),
  }),
  triggers: z.record(z.string(), z.unknown()),
  searches: z.record(z.string(), z.unknown()),
  creates: z.record(z.string(), z.unknown()),
});
const CoreSchema = z.looseObject({
  createAppTester: z.custom<typeof createAppTester>(
    (value) => typeof value === "function",
  ),
});
const MetadataSchema = z.looseObject({ version: z.string(), main: z.string() });

const root = new URL("../", import.meta.url);
const metadata = MetadataSchema.parse(
  JSON.parse(await readFile(new URL("package.json", root), "utf8")),
);
const temporary = await mkdtemp(join(tmpdir(), "sarj-zapier-package-"));
nock.disableNetConnect();
try {
  execFileSync(
    "unzip",
    ["-q", fileURLToPath(new URL("build/build.zip", root)), "-d", temporary],
    { stdio: "pipe" },
  );
  const load = createRequire(join(temporary, "package.json"));
  const packagedMetadata = MetadataSchema.parse(load("./package.json"));
  assert.equal(packagedMetadata.version, metadata.version);
  assert.equal(packagedMetadata.main, "index.js");
  const app = NativeAppSchema.parse(load("./index.js"));
  assert.equal(app.version, metadata.version);
  assert.deepEqual(Object.keys(app.triggers).toSorted(), [
    "call_completed",
    "new_call",
    "report_ready",
    "scenarios",
  ]);
  assert.equal(Object.keys(app.searches).length, 4);
  assert.equal(Object.keys(app.creates).length, 3);
  assert.deepEqual(
    app.authentication.fields.map((field) => field.key),
    ["connectionName", "apiKey"],
  );
  const core = CoreSchema.parse(load("zapier-platform-core"));
  const run = core.createAppTester(app);
  nock("https://platform-api.sarj.ai", {
    reqheaders: { authorization: "Bearer SYNTHETIC_PACKAGE_KEY" },
  })
    .get("/api/v1/calls")
    .query({ limit: 1 })
    .reply(200, { data: { calls: [] } });
  assert.deepEqual(
    await run(app.authentication.test, {
      authData: {
        apiKey: "SYNTHETIC_PACKAGE_KEY",
        connectionName: "Synthetic organization",
      },
      inputData: {},
    }),
    { environment: "production" },
  );
  assert.equal(nock.isDone(), true);
  await assert.rejects(
    run(app.authentication.test, {
      authData: {
        apiKey: "SYNTHETIC_PACKAGE_KEY",
        connectionName: "Synthetic organization",
        environment: "dev",
      },
      inputData: {},
    }),
    /supported Sarj environment/,
  );
  process.stdout.write(
    `${JSON.stringify({
      packagedRuntime: "passed",
      version: app.version,
      standaloneEntry: "index.js",
      realNetworkDisabled: true,
    })}\n`,
  );
} finally {
  nock.cleanAll();
  nock.enableNetConnect();
  await rm(temporary, { recursive: true, force: true });
}
