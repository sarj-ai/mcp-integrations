// Make runs IML, so compile the shared operation catalogue to the official VS Code SDK layout.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const core = require("../packages/connector-core/dist");
const root = fileURLToPath(
  new URL("../integrations/make/app/", import.meta.url),
);
const check = process.argv.includes("--check");
async function put(file, value) {
  const text =
    typeof value === "string" ? value : JSON.stringify(value, null, 2) + "\n";
  const target = path.join(root, file);
  if (check) {
    if ((await readFile(target, "utf8")) !== text)
      throw Error(`Generated Make file drifted: ${file}`);
  } else {
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, text);
  }
  return file;
}
const manifest = {
  fileVersion: 1,
  generalCodeFiles: {
    base: "base.iml.json",
    common: "common.iml.json",
    groups: null,
    readme: "README.md",
  },
  components: {
    connection: {},
    endpoint: {},
    function: {},
    module: {},
    rpc: {},
    webhook: {},
  },
  origins: [],
};
const clean = {
  sanitize: [
    "request.headers.authorization",
    "request.headers.Authorization",
    "request.body",
    "response.body",
  ],
};
const genericError = {
  message:
    "Sarj rejected the request. Check scope, organization admission and inputs. Use the request ID in Sarj for support.",
  type: "RuntimeError",
};
const errorMessage =
  '{{ifempty(get(common.errors; body.error.type); "Sarj could not complete the request. Check its request ID in Sarj.")}}';
await put("common.iml.json", {
  errors: Object.fromEntries(
    Object.entries(core.errors).map(([key, value]) => [key, value.en]),
  ),
});
await put("base.iml.json", {
  baseUrl: core.environments.production.api,
  followRedirects: false,
  followAllRedirects: false,
  timeout: 12000,
  headers: {
    authorization: "Bearer {{connection.apiKey}}",
    Accept: "application/json",
  },
  response: {
    valid: "{{statusCode >= 200 && statusCode < 300}}",
    error: {
      ...genericError,
      message: errorMessage,
      401: {
        type: "InvalidAccessTokenError",
        message: core.errors.unauthorized.en,
      },
    },
  },
  log: clean,
});
manifest.components.connection.sarj = {
  label: "Sarj API Key",
  connectionType: "basic",
  codeFiles: {
    params: "connections/sarj/sarj.params.iml.json",
    communication: "connections/sarj/sarj.communication.iml.json",
    common: "connections/sarj/sarj.common.iml.json",
  },
};
await put(manifest.components.connection.sarj.codeFiles.common, {
  errors: Object.fromEntries(
    Object.entries(core.errors).map(([key, value]) => [key, value.en]),
  ),
});
await put(manifest.components.connection.sarj.codeFiles.params, [
  {
    name: "apiKey",
    type: "password",
    label: "API Key",
    required: true,
    editable: true,
    help: "From https://platform.sarj.ai/api-keys. Calls: calls:read; call actions: calls:write; scenario dropdown: scenarios:read. Use only needed scopes.",
  },
]);
await put(manifest.components.connection.sarj.codeFiles.communication, {
  url: core.environments.production.api + "/calls",
  method: "GET",
  qs: { limit: 1 },
  followRedirects: false,
  followAllRedirects: false,
  headers: {
    authorization: "Bearer {{parameters.apiKey}}",
    Accept: "application/json",
  },
  response: {
    valid: "{{statusCode == 200 && body.data.calls != null}}",
    error: { ...genericError, message: errorMessage },
  },
  log: clean,
});
function parameter(f) {
  return {
    name: f.key,
    label: f.label.en,
    type: {
      string: "text",
      datetime: "date",
      integer: "uinteger",
      json: "text",
    }[f.type],
    required: !!f.required,
    help: f.help.en,
    ...(f.key === "call_id"
      ? {
          validate: {
            pattern:
              "^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$",
          },
        }
      : {}),
    ...(f.key === "phone_number"
      ? { validate: { pattern: "^\\+[1-9][0-9]{7,14}$" } }
      : {}),
    ...(f.key === "limit"
      ? { default: 100, validate: { min: 1, max: 100 } }
      : {}),
    ...(f.choices
      ? {
          type: "select",
          options: f.choices.map((value) => ({ value, label: value })),
        }
      : {}),
    ...(f.dynamic === "scenarios"
      ? { type: "select", options: "rpc://listScenarios" }
      : {}),
  };
}
const output = Object.entries(core.samples.call).map(([name, value]) => ({
  name,
  label: name,
  type: name.endsWith("_at")
    ? "date"
    : typeof value === "number"
      ? "number"
      : "text",
}));
const contract = JSON.parse(
  await readFile(
    new URL(
      "../packages/connector-core/contracts/sarj-api.json",
      import.meta.url,
    ),
    "utf8",
  ),
);
function schemaFields(name) {
  function spec(schema, depth = 0) {
    if (schema.$ref) {
      if (depth > 5) return { type: "any" };
      return spec(contract.schemas[schema.$ref.split("/").at(-1)], depth + 1);
    }
    if (schema.anyOf || schema.oneOf) {
      const variants = (schema.anyOf ?? schema.oneOf).filter(
        (x) => x.type !== "null",
      );
      return variants.length === 1 ? spec(variants[0], depth) : { type: "any" };
    }
    if (schema.type === "object")
      return {
        type: "collection",
        ...(schema.properties
          ? {
              spec: Object.entries(schema.properties).map(([name, value]) => ({
                name,
                label: value.title ?? name,
                ...spec(value, depth + 1),
              })),
            }
          : {}),
      };
    if (schema.type === "array")
      return { type: "array", spec: spec(schema.items, depth + 1) };
    return {
      type:
        schema.format === "date-time"
          ? "date"
          : ({
              string: "text",
              integer: "number",
              number: "number",
              boolean: "boolean",
            }[schema.type] ?? "any"),
    };
  }
  return spec(contract.schemas[name]).spec;
}
const summary = {
  id: "{{item.id}}",
  created_at: "{{parseDate(item.created_at)}}",
  status: "{{item.status}}",
  duration: "{{item.duration}}",
  outcome: "{{item.outcome}}",
  call_url: core.environments.production.app + "/calls?callId={{item.id}}",
};
async function module(
  op,
  communication,
  params = op.fields.map(parameter),
  type,
) {
  const key = op.key;
  const prefix = `modules/${key}/${key}`;
  const codeFiles = {
    communication: `${prefix}.communication.iml.json`,
    [type === "trigger" ? "staticParams" : "mappableParams"]:
      `${prefix}.${type === "trigger" ? "static-parameters" : "mappable-parameters"}.iml.json`,
    interface: `${prefix}.interface.iml.json`,
    samples: `${prefix}.samples.iml.json`,
  };
  if (type === "trigger") codeFiles.epoch = `${prefix}.epoch.iml.json`;
  manifest.components.module[key] = {
    label: op.label.en,
    description: op.help.en,
    moduleType:
      type ??
      (op.kind === "search" && key === "find_calls" ? "search" : "action"),
    connection: "sarj",
    codeFiles,
  };
  await put(codeFiles.communication, communication);
  await put(
    codeFiles[type === "trigger" ? "staticParams" : "mappableParams"],
    params,
  );
  await put(
    codeFiles.interface,
    key === "api_call"
      ? [
          { name: "statusCode", type: "number", label: "Status Code" },
          { name: "body", type: "any", label: "Body" },
          { name: "headers", type: "collection", label: "Headers" },
        ]
      : key === "get_analysis"
        ? schemaFields("CallAnalysisData")
        : key === "get_transcript"
          ? schemaFields("CallTranscriptData")
          : key === "get_call"
            ? schemaFields("PublicCallDetail")
            : op.method === "POST"
              ? schemaFields("PublicCall")
              : output,
  );
  await put(codeFiles.samples, op.sample);
  if (type === "trigger")
    await put(codeFiles.epoch, {
      response: { output: { date: "{{now}}", label: "From now on" } },
    });
}
const page = {
  qs: { cursor: "{{body.data.next_cursor}}" },
  condition: '{{body.data.next_cursor != null && body.data.next_cursor != ""}}',
};
for (const op of core.operations) {
  if (op.kind === "trigger") continue;
  const communication = {
    url: op.path.replace("{call_id}", "{{encodeURL(parameters.call_id)}}"),
    method: op.method,
    response: { output: "{{body.data}}" },
  };
  if (op.method === "POST") {
    communication.body = {};
    // RuntimeError prevents an ambiguous create from being represented as a retriable rate-limit result.
    communication.response.error = {
      ...genericError,
      message:
        op.key === "place_call" ? core.ambiguousCreateHelp.en : errorMessage,
    };
    if (op.key === "place_call")
      communication.body = {
        scenario_id: "{{parameters.scenario_id}}",
        phone_number: "{{parameters.phone_number}}",
        variables: '{{parseJSON(ifempty(parameters.variables; "{}"))}}',
        language: '{{ifempty(parameters.language; "ar")}}',
        scheduled_at:
          '{{if(parameters.scheduled_at; formatDate(parameters.scheduled_at; "YYYY-MM-DDTHH:mm:ss.SSSZ"); null)}}',
      };
    if (op.key === "reschedule_call")
      communication.body = {
        scheduled_at:
          '{{formatDate(parameters.scheduled_at; "YYYY-MM-DDTHH:mm:ss.SSSZ")}}',
      };
  }
  if (op.key === "find_calls") {
    communication.qs = Object.fromEntries(
      op.fields.map((f) => [
        f.key,
        f.type === "datetime"
          ? `{{if(parameters.${f.key}; formatDate(parameters.${f.key}; "YYYY-MM-DDTHH:mm:ss.SSSZ"); null)}}`
          : `{{parameters.${f.key}}}`,
      ]),
    );
    communication.response = {
      limit: "{{parameters.limit}}",
      iterate: "{{body.data.calls}}",
      output: summary,
    };
    communication.pagination = page;
  }
  await module(op, communication);
}
const completed = core.operations.find((op) => op.key === "call_completed");
const finalCondition = core.terminalStatuses
  .map((status) => `item.status == "${status}"`)
  .join(" || ");
await module(
  completed,
  {
    url: "/calls",
    method: "GET",
    qs: { limit: 100 },
    response: {
      limit: "{{parameters.limit}}",
      iterate: {
        container: "{{body.data.calls}}",
        condition: `{{(${finalCondition})}}`,
      },
      output: summary,
      trigger: {
        id: "{{item.id}}",
        date: "{{parseDate(ifempty(item.ended_at; item.created_at))}}",
        type: "date",
        order: "unordered",
      },
    },
    pagination: {
      ...page,
      condition: "{{body.data.next_cursor != null && pagination.page <= 3}}",
    },
  },
  [
    {
      name: "limit",
      label: "Limit",
      type: "uinteger",
      default: 100,
      required: true,
      validate: { min: 1, max: 300 },
      help: "Scans at most three pages. Uses ended time, falling back to creation time when unavailable. Older terminal records can fall behind the watermark; use a dashboard webhook for complete delivery.",
    },
  ],
  "trigger",
);
const report = core.operations.find((op) => op.key === "report_ready");
// Collect details with repeat, then emit from generated_at, never from the original call creation time.
await module(
  report,
  [
    {
      url: "/calls",
      method: "GET",
      qs: { limit: 20 },
      response: {
        temp: {
          callIds: '{{map(body.data.calls; "id")}}',
          index: 1,
          reports: [],
        },
      },
    },
    {
      condition: "{{length(temp.callIds) > 0}}",
      url: "/calls/{{get(temp.callIds; temp.index)}}",
      method: "GET",
      response: {
        temp: {
          index: "{{temp.index + 1}}",
          reports:
            "{{if(body.data.report != null; add(temp.reports; body.data); temp.reports)}}",
        },
      },
      repeat: {
        condition: "{{temp.index <= length(temp.callIds)}}",
        delay: 0,
        limit: 20,
      },
    },
    {
      response: {
        limit: "{{parameters.limit}}",
        iterate: "{{temp.reports}}",
        output: summary,
        trigger: {
          id: "{{item.id}}",
          date: "{{parseDate(item.report.generated_at)}}",
          type: "date",
          order: "unordered",
        },
      },
    },
  ],
  [
    {
      name: "limit",
      label: "Limit",
      type: "uinteger",
      default: 20,
      required: true,
      validate: { min: 1, max: 20 },
      help: "Checks reports on the latest 20 calls. Reports becoming ready outside that window are not detected. Use call.report_generated via a manually configured webhook at higher volume.",
    },
  ],
  "trigger",
);
const rpcPrefix = "rpcs/listScenarios/listScenarios";
manifest.components.rpc.listScenarios = {
  label: "List Scenarios",
  connection: "sarj",
  codeFiles: {
    communication: rpcPrefix + ".communication.iml.json",
    params: rpcPrefix + ".parameters.iml.json",
  },
};
await put(rpcPrefix + ".parameters.iml.json", []);
await put(rpcPrefix + ".communication.iml.json", {
  url: "/scenarios",
  method: "GET",
  qs: { limit: 100 },
  response: {
    limit: 1000,
    iterate: "{{body.data.scenarios}}",
    output: { label: "{{item.name}}", value: "{{item.id}}" },
  },
  pagination: {
    ...page,
    condition: "{{body.data.next_cursor != null && pagination.page <= 10}}",
  },
});
await module(
  {
    key: "api_call",
    label: { en: "Make an API Call" },
    help: {
      en: "Sends a custom API call to Sarj. Reconcile any ambiguous POST /calls result before retrying.",
    },
    fields: [],
    sample: { statusCode: 200, body: { data: {} } },
  },
  {
    url: "https://platform-api.sarj.ai{{parameters.path}}",
    method: "{{parameters.method}}",
    qs: { "{{...}}": '{{toCollection(parameters.query; "key"; "value")}}' },
    headers: {
      "{{...}}": '{{toCollection(parameters.headers; "key"; "value")}}',
    },
    type: "json",
    body: "{{if(parameters.body; parseJSON(parameters.body); null)}}",
    response: {
      output: {
        statusCode: "{{statusCode}}",
        body: "{{body}}",
        headers: "{{headers}}",
      },
      error: {
        ...genericError,
        message:
          "Sarj could not complete this API call. A POST /calls may have succeeded; reconcile in Sarj before retrying.",
      },
    },
  },
  [
    {
      name: "path",
      label: "API Path",
      type: "text",
      required: true,
      help: "Relative to https://platform-api.sarj.ai, e.g. /api/v1/calls. No host, query string or traversal. Use Query for query parameters.",
      validate: {
        pattern: "^/api/v[0-9]+/[A-Za-z0-9_-]+(?:/[A-Za-z0-9_-]+)*$",
      },
    },
    {
      name: "method",
      label: "Method",
      type: "select",
      required: true,
      default: "GET",
      options: ["GET", "POST", "PUT", "PATCH", "DELETE"].map((value) => ({
        value,
        label: value,
      })),
    },
    {
      name: "headers",
      label: "Headers",
      type: "array",
      help: "Optional nonsecret headers. Authorization is supplied by the connection.",
      spec: [
        { name: "key", type: "text", label: "Key", required: true },
        { name: "value", type: "text", label: "Value" },
      ],
    },
    {
      name: "query",
      label: "Query",
      type: "array",
      spec: [
        { name: "key", type: "text", label: "Key", required: true },
        { name: "value", type: "text", label: "Value" },
      ],
    },
    {
      name: "body",
      label: "Body",
      type: "text",
      help: "Optional JSON body. Never put credentials here.",
    },
  ],
  "universal",
);
await put(
  "README.md",
  "# Sarj AI custom app\n\nGenerated from packages/connector-core and scripts/generate-make-app.mjs. No origin or app record is configured. API credentials belong only in the password connection field. See ../README.md for private installation, runtime validation and polling bounds.\n",
);
await put("makecomapp.json", manifest);
console.log(
  `${check ? "Checked" : "Generated"} Make SDK app: ${Object.keys(manifest.components.module).length} modules, one connection and one scenario RPC.`,
);
