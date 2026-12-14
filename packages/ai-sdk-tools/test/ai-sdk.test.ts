import assert from "node:assert/strict";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

import { generateText, isStepCount } from "ai";
import { z } from "zod";
const DefaultSchema = z.object({ default: z.number() });

import {
  openSyntheticMcp,
  SYNTHETIC_TOKEN,
} from "../examples/synthetic-mcp.js";
import { syntheticModel } from "../examples/synthetic-model.js";
import { sarjRegistryEntry } from "../registry/sarj-registry-entry.js";
import { createSarjTools, SARJ_READ_TOOL_NAMES } from "../src/index.js";

await test("generateText validates and executes all four tools with the current AI SDK", async (t) => {
  const server = await openSyntheticMcp();
  t.after(async () => server.close());
  const sarj = await createSarjTools({
    apiKey: SYNTHETIC_TOKEN,
    endpoint: server.endpoint,
  });
  t.after(async () => sarj.close());
  const model = syntheticModel();
  const result = await generateText({
    model,
    tools: sarj.tools,
    stopWhen: isStepCount(2),
    prompt: "Use the synthetic read tools.",
  });
  assert.deepEqual(
    server.calls.map((call) => call.name).toSorted(),
    [...SARJ_READ_TOOL_NAMES].toSorted(),
  );
  assert.equal(result.steps.length, 2);
  assert.equal(result.steps[0]?.toolResults.length, 4);
  assert.equal(result.text, "Four synthetic Sarj read tools completed.");
  const advertised = model.doGenerateCalls[0]?.tools;
  assert.ok(advertised);
  assert.deepEqual(
    advertised.map((tool) => tool.name),
    SARJ_READ_TOOL_NAMES,
  );
  const list = advertised[0];
  assert.ok(list?.type === "function");
  assert.equal(list.inputSchema.additionalProperties, false);
  const properties = list.inputSchema.properties;
  assert.ok(properties);
  const limit = DefaultSchema.parse(properties["limit"]);
  assert.equal(limit.default, 20);
});

await test("registry codeExample runs against the real AI SDK and a synthetic MCP endpoint", async (t) => {
  const server = await openSyntheticMcp();
  t.after(async () => server.close());
  let closed = false;
  const output: unknown[] = [];
  const source = sarjRegistryEntry.codeExample
    .replace("import { generateText, isStepCount } from 'ai';", "")
    .replace("import { createSarjTools } from '@sarj-ai/ai-sdk-tools';", "");

  const executeExample = (
    generateTextImpl: unknown,
    stepCount: unknown,
    createTools: unknown,
    process: unknown,
    console: unknown,
  ): unknown =>
    runInNewContext(
      `(async () => {${source}})()`,
      {
        generateText: generateTextImpl,
        isStepCount: stepCount,
        createSarjTools: createTools,
        process,
        console,
      },
      { timeout: 30_000 },
    );
  const result: unknown = executeExample(
    async (options: Parameters<typeof generateText>[0]) =>
      generateText({ ...options, model: syntheticModel() }),
    isStepCount,
    async (options: Parameters<typeof createSarjTools>[0]) => {
      const instance = await createSarjTools({
        ...options,
        endpoint: server.endpoint,
      });
      return {
        tools: instance.tools,
        close: async () => {
          closed = true;
          await instance.close();
        },
      };
    },
    { env: { SARJ_API_KEY: SYNTHETIC_TOKEN } },
    {
      log: (value: unknown) => {
        output.push(value);
      },
    },
  );
  await Promise.resolve(result);
  assert.ok(closed);
  assert.deepEqual(output, ["Four synthetic Sarj read tools completed."]);
  assert.equal(server.calls.length, 4);
});
