import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { z } from "zod";

const packageDirectory = fileURLToPath(new URL("..", import.meta.url));
const ManifestSchema = z.object({
  name: z.string(),
  devDependencies: z.object({
    ai: z.string(),
    typescript: z.string(),
    "@types/node": z.string(),
  }),
});
const PackedSchema = z
  .array(
    z.object({
      id: z.string(),
      filename: z.string(),
      entryCount: z.number().check(z.int()).nonnegative(),
      size: z.number().nonnegative(),
      files: z.array(z.object({ path: z.string() })),
    }),
  )
  .min(1);
const manifest = ManifestSchema.parse(
  JSON.parse(await readFile(join(packageDirectory, "package.json"), "utf8")),
);
const directory = await mkdtemp(join(tmpdir(), "sarj-ai-sdk-consumer-"));

function run(command: string, args: string[], cwd = directory) {
  try {
    return execFileSync(command, args, {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (error) {
    throw new Error(`Packed-consumer command failed: ${command}.`, {
      cause: error,
    });
  }
}

try {
  const output = run(
    "npm",
    ["pack", "--json", "--pack-destination", directory],
    packageDirectory,
  );
  const metadata = /\[\s*\{[\s\S]*$/.exec(output)?.[0];
  assert.ok(metadata, "npm pack must produce package metadata.");
  const packed = PackedSchema.parse(JSON.parse(metadata))[0];
  assert.ok(packed);
  assert.deepEqual(
    packed.files.map((file) => file.path).toSorted(),
    [
      "LICENSE",
      "README.md",
      "dist/errors.d.ts",
      "dist/errors.js",
      "dist/index.d.ts",
      "dist/index.js",
      "dist/schemas.d.ts",
      "dist/schemas.js",
      "package.json",
    ].toSorted(),
  );
  const archive = resolve(directory, packed.filename);

  await writeFile(
    join(directory, "package.json"),
    JSON.stringify({
      private: true,
      type: "module",
      dependencies: {
        [manifest.name]: `file:${archive}`,
        ai: manifest.devDependencies.ai,
        typescript: manifest.devDependencies.typescript,
        "@types/node": manifest.devDependencies["@types/node"],
      },
    }),
  );
  await writeFile(
    join(directory, "tsconfig.json"),
    JSON.stringify({
      compilerOptions: {
        target: "ES2022",
        module: "NodeNext",
        moduleResolution: "NodeNext",
        strict: true,
        skipLibCheck: false,
        types: ["node"],
        noEmit: true,
      },
      include: ["consumer.ts"],
    }),
  );
  await writeFile(
    join(directory, "consumer.ts"),
    `
import { generateText, isStepCount, type LanguageModel, type InferToolInput } from 'ai';
import { createSarjTools, type ListCallsInput, type SarjReadTools } from '@sarj-ai/ai-sdk-tools';
export async function example(model: LanguageModel, credential: string) {
  const sarj = await createSarjTools({ apiKey: credential });
  try { return await generateText({ model, tools: sarj.tools, prompt: 'Read call statuses.', stopWhen: isStepCount(2) }); }
  finally { await sarj.close(); }
}
export function types(tools: SarjReadTools) {
  const filters: ListCallsInput = { limit: 3 };
  const call: InferToolInput<typeof tools.getCall> = { call_id: '11111111-1111-4111-8111-111111111111' };

  // @ts-expect-error write tools must not be exposed
  tools.startCall;

  // @ts-expect-error list limit must be a number
  const invalid: ListCallsInput = { limit: 'three' };

  // @ts-expect-error supplying two credentials is invalid
  createSarjTools({ apiKey: 'synthetic-only', accessToken: 'synthetic-only' });
  return { filters, call, invalid };
}
`,
  );
  await writeFile(
    join(directory, "smoke.mjs"),
    `
import assert from 'node:assert/strict';
import { createSarjTools, SARJ_MCP_ENDPOINT, SARJ_READ_TOOL_NAMES, SarjToolsError, sarjInputSchemas } from '@sarj-ai/ai-sdk-tools';
assert.equal(SARJ_MCP_ENDPOINT, 'https://platform-api.sarj.ai/api/v1/mcp');
assert.deepEqual(SARJ_READ_TOOL_NAMES, ['listCalls', 'getCall', 'getCallTranscript', 'getCallAnalysis']);
assert.equal(sarjInputSchemas.listCalls.safeParse({ limit: 101 }).success, false);
await assert.rejects(createSarjTools({ apiKey: '' }), error => error instanceof SarjToolsError && error.code === 'CONFIGURATION');
`,
  );
  run("npm", ["install"]);
  run(process.execPath, ["smoke.mjs"]);
  run(join(directory, "node_modules", ".bin", "tsc"), ["--noEmit"]);
  process.stdout.write(
    JSON.stringify({
      package: packed.id,
      files: packed.entryCount,
      bytes: packed.size,
      esmImport: "passed",
      strictConsumerTypes: "passed",
      readToolTypes: "passed",
      liveRequests: 0,
    }),
  );
} finally {
  await rm(directory, { recursive: true, force: true });
}
