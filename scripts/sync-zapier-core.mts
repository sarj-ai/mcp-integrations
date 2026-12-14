import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
const {
  values: { check = false },
} = parseArgs({ options: { check: { type: "boolean" } } });
const source = new URL("../packages/connector-core/dist/", import.meta.url);
const targets = [
  new URL("../integrations/zapier/lib/core/", import.meta.url),
  new URL("../integrations/zapier/dist/lib/core/", import.meta.url),
];
await Promise.all(
  targets.map(async (target) => mkdir(target, { recursive: true })),
);
for (const name of [
  "index.js",
  "operations.js",
  "index.d.ts",
  "operations.d.ts",
  "api-types.d.ts",
  "transport.d.ts",
  "clients/native-transport.js",
  "clients/native-transport.d.ts",
]) {
  // eslint-disable-next-line no-await-in-loop -- Keep generated file IO bounded and compare each source before advancing.
  const text = `// Generated from packages/connector-core; run make build.\n${await readFile(
    new URL(name, source),
    "utf8",
  )}`;
  for (const target of targets) {
    const file = new URL(name, target);
    if (check) {
      // eslint-disable-next-line no-await-in-loop -- Verify each copied file before processing the next target.
      if ((await readFile(file, "utf8")) !== text)
        throw new Error(`Zapier core drift: ${name}`);
    } else {
      // eslint-disable-next-line no-await-in-loop -- Create the target directory before its generated file.
      await mkdir(dirname(fileURLToPath(file)), { recursive: true });
      // eslint-disable-next-line no-await-in-loop -- Complete each generated file before processing the next target.
      await writeFile(file, text);
    }
  }
}
process.stdout.write("Zapier contains the current shared core.");
