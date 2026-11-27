// Run `npm run example`. No Sarj account, external model, or real dataset is used.
import assert from 'node:assert/strict';
import { generateText, isStepCount } from 'ai';
import { createSarjTools, SARJ_READ_TOOL_NAMES } from '../src/index.js';
import { openSyntheticMcp, SYNTHETIC_TOKEN } from './synthetic-mcp.js';
import { syntheticModel } from './synthetic-model.js';

const server = await openSyntheticMcp();
try {
  const sarj = await createSarjTools({
    apiKey: SYNTHETIC_TOKEN,
    endpoint: server.endpoint,
  });
  try {
    const result = await generateText({
      model: syntheticModel(),
      tools: sarj.tools,
      prompt: 'Exercise the four synthetic read tools.',
      stopWhen: isStepCount(2),
    });
    assert.deepEqual(
      server.calls.map((call) => call.name).sort(),
      [...SARJ_READ_TOOL_NAMES].sort(),
    );
    assert.equal(result.steps[0]?.toolResults.length, 4);
    console.log(result.text); // This result contains only synthetic fixture text.
  } finally {
    await sarj.close();
  }
} finally {
  await server.close();
}
