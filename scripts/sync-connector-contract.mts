import { hash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { isDeepStrictEqual, parseArgs } from "node:util";

import { format } from "oxfmt";
import type { z } from "zod";

import style from "../oxfmt.config.mts";
import {
  ContractSchema,
  OpenApiDocumentSchema,
  type SchemaDefinition,
  type SnapshotOperationSchema,
} from "./contract-schemas.mts";
const root = new URL("../packages/connector-core/", import.meta.url);
const url = "https://platform-docs.sarj.ai/api-reference/openapi.json";
const contractPath = new URL("contracts/sarj-api.json", root);
const { values } = parseArgs({
  options: {
    input: { type: "string" },
    live: { type: "boolean" },
    check: { type: "boolean" },
  },
});
let contract: z.output<typeof ContractSchema>;
if (values.input !== undefined || values.live === true) {
  const input = values.input;
  let bytes: Buffer;
  if (input !== undefined) bytes = await readFile(input);
  else {
    const response = await fetch(url);
    bytes = Buffer.from(await response.arrayBuffer());
  }
  const spec = OpenApiDocumentSchema.parse(JSON.parse(bytes.toString()));
  const schemas: Record<string, SchemaDefinition> = {};
  const included = new Set<string>();
  function include(name: string | undefined) {
    if (name === undefined) throw new Error("Missing schema name");
    if (included.has(name)) return;
    included.add(name);
    const schema = spec.components.schemas[name];
    if (!schema) throw new Error(`Missing schema: ${name}`);
    schemas[name] = schema;
    for (const match of JSON.stringify(schema).matchAll(
      /#\/components\/schemas\/([^"\\]+)/g,
    ))
      include(match[1]);
  }
  for (const name of [
    "CreateCallRequest",
    "RescheduleCallRequest",
    "PublicCall",
    "PublicCallDetail",
    "CallSummary",
    "CallListData",
    "CallAnalysisData",
    "CallTranscriptData",
    "ScenarioListData",
    "TerminalCallStatus",
    "CallEndedWebhook",
    "CallReportGeneratedWebhook",
  ])
    include(name);
  const paths: Record<
    string,
    Record<string, z.output<typeof SnapshotOperationSchema>>
  > = {};
  for (const path of [
    "/calls",
    "/calls/{call_id}",
    "/calls/{call_id}/transcript",
    "/calls/{call_id}/analysis",
    "/calls/{call_id}/cancel",
    "/calls/{call_id}/reschedule",
    "/scenarios",
  ]) {
    paths[path] = {};
    for (const method of path === "/calls"
      ? ["get", "post"]
      : path.endsWith("cancel") || path.endsWith("reschedule")
        ? ["post"]
        : ["get"]) {
      const op = spec.paths[path]?.[method];
      if (!op) throw new Error(`Missing operation: ${method} ${path}`);
      for (const match of JSON.stringify({
        body: op.requestBody,
        responses: op.responses,
      }).matchAll(/#\/components\/schemas\/([^"\\]+)/g))
        include(match[1]);
      paths[path][method] = {
        operationId: op.operationId,
        parameters: op.parameters ?? [],
        requestBody: op.requestBody ?? null,
        responses: Object.fromEntries(
          Object.entries(op.responses)
            .filter(([code]) => code.startsWith("2"))
            .map(([code, response]) => [
              code,
              response.content?.["application/json"]?.schema ?? null,
            ]),
        ),
      };
    }
  }
  contract = {
    source: url,
    fetched: "2026-12-13",
    sourceSha256: hash("sha256", bytes),
    paths,
    schemas,
  };
  if (values.live === true) {
    const pinned = ContractSchema.parse(
      JSON.parse(await readFile(contractPath, "utf8")),
    );
    if (
      !isDeepStrictEqual(
        { paths: pinned.paths, schemas: pinned.schemas },
        { paths, schemas },
      )
    )
      throw new Error(
        "Relevant live API contract changed; review and sync it before release.",
      );
    process.stdout.write(
      "Relevant live Sarj API contract matches the reviewed snapshot.",
    );
    process.exit(0);
  }
  await writeFile(contractPath, `${JSON.stringify(contract, null, 2)}\n`);
} else
  contract = ContractSchema.parse(
    JSON.parse(await readFile(contractPath, "utf8")),
  );
function type(s: SchemaDefinition | undefined): string {
  if (s === undefined) return "unknown";
  if (s.$ref) return s.$ref.split("/").at(-1) ?? "unknown";
  if (s.const !== undefined) return JSON.stringify(s.const);
  if (s.enum) return s.enum.map((x) => JSON.stringify(x)).join(" | ");
  if (s.anyOf || s.oneOf)
    return (s.anyOf ?? s.oneOf ?? []).map(type).join(" | ");
  if (s.allOf) return s.allOf.map(type).join(" & ");
  if (s.type === "array") return `Array<${type(s.items)}>`;
  if (s.type === "object") {
    const required = new Set(s.required);
    const fields = Object.entries(s.properties ?? {})
      .map(
        ([key, value]) =>
          `${JSON.stringify(key)}${required.has(key) ? "" : "?"}: ${type(value)};`,
      )
      .join(" ");
    if (fields) return `{ ${fields} }`;
    return `Record<string, ${s.additionalProperties !== undefined && s.additionalProperties !== true && s.additionalProperties !== false ? type(s.additionalProperties) : "unknown"}>`;
  }
  return (
    {
      integer: "number",
      number: "number",
      string: "string",
      boolean: "boolean",
      null: "null",
    }[s.type ?? ""] ?? "unknown"
  );
}
const rawOutput = `// Generated by scripts/sync-connector-contract.mts from the pinned Sarj OpenAPI subset.\n${Object.entries(
  contract.schemas,
)
  .toSorted(([a], [b]) => a.localeCompare(b))
  .map(([name, s]) => `export type ${name} = ${type(s)};`)
  .join("\n")}\n`;
const formatted = await format("api-types.ts", rawOutput, style);
if (formatted.errors.length > 0)
  throw new Error("Generated API types could not be formatted.");
const output = formatted.code;
const outputPath = new URL("src/api-types.ts", root);
if (values.check === true) {
  if ((await readFile(outputPath, "utf8")) !== output)
    throw new Error(
      "Generated API types drifted. Run node scripts/sync-connector-contract.mts.",
    );
  process.stdout.write("Generated API types match the pinned Sarj contract.");
} else await writeFile(outputPath, output);
