import { readFile, writeFile, mkdir } from "node:fs/promises";
const source = new URL("../packages/connector-core/dist/", import.meta.url);
const target = new URL("../integrations/zapier/lib/core/", import.meta.url);
await mkdir(target, { recursive: true });
for (const name of ["index.js", "operations.js"]) {
  const text =
    "// Generated from packages/connector-core; run make build.\n" +
    (await readFile(new URL(name, source), "utf8"));
  const file = new URL(name, target);
  if (process.argv.includes("--check")) {
    if ((await readFile(file, "utf8")) !== text)
      throw Error(`Zapier core drift: ${name}`);
  } else await writeFile(file, text);
}
console.log("Zapier contains the current shared core.");
