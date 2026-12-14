import * as platform from "zapier-platform-core";
import type { ZObject, Bundle } from "zapier-platform-core";

import * as core from "./lib/core/index.js";
import type {
  Field as CoreField,
  OperationKey,
} from "./lib/core/operations.js";
import packageMetadata from "./package.json";
const { version } = packageMetadata;

function client(z: ZObject, bundle: Bundle) {
  const apiKey = bundle.authData["apiKey"];
  if (apiKey === undefined) throw new core.SarjError("invalid_key");
  const environment = bundle.authData["environment"];
  if (environment !== undefined && environment !== "production")
    throw new core.SarjError("invalid_environment");
  return new core.SarjClient({
    apiKey,
    environment: "production",
    transport: async (request) => {
      const response = await z.request<unknown>({
        url: request.url,
        method: request.method,
        headers: request.headers,
        ...(!(request.body === undefined) && { body: request.body }),
        redirect: "manual",
        skipThrowForStatus: true,
      });
      return {
        status: response.status,
        body: response.data,
        retryAfter: response.getHeader("retry-after") ?? null,
      };
    },
  });
}
function perform<T>(
  fn: (api: core.SarjClient, bundle: Bundle, z: ZObject) => T | Promise<T>,
  write = false,
) {
  return async (z: ZObject, bundle: Bundle) => {
    try {
      return await fn(client(z, bundle), bundle, z);
    } catch (error) {
      if (!(error instanceof core.SarjError))
        throw new z.errors.Error(
          "Sarj could not complete the request.",
          "RequestFailed",
        );
      if (error.type === "unauthorized")
        throw new z.errors.ExpiredAuthError(error.message);
      if (!write && error.type === "rate_limited")
        throw new z.errors.ThrottledError(error.message, error.retryAfter);
      const message = error.requestId
        ? `${error.message} Request ID: ${error.requestId}`
        : error.message;

      throw new z.errors.Error(
        message,
        error.reconcile ? "ReconcileCreate" : error.type,
        error.status === 0 ? 400 : error.status,
      );
    }
  };
}
function inputField(field: CoreField) {
  return {
    key: field.key,
    label: field.label.en,
    type: {
      datetime: "datetime",
      integer: "integer",
      json: "text",
      string: "string",
    }[field.type],
    required: field.required === true,
    helpText: field.help.en,
    ...(!!field.choices && { choices: field.choices }),
    ...(!!field.dynamic && {
      dynamic:
        field.dynamic === "scenarios" ? "scenarios.id.name" : "new_call.id.id",
    }),
  };
}
const outputFields = Object.keys(core.samples.call).map((key) => ({
  key,
  label: key
    .split("_")
    .map((x) => x.charAt(0).toUpperCase() + x.slice(1))
    .join(" "),
  type:
    key === "created_at"
      ? "datetime"
      : key === "duration"
        ? "number"
        : "string",
}));
interface Definition {
  key: string;
  noun: string;
  display: { label: string; description: string; hidden?: boolean };
  operation: {
    perform: (z: ZObject, bundle: Bundle) => Promise<unknown>;
    sample: unknown;
    outputFields: unknown[];
    inputFields?: ReturnType<typeof inputField>[];
  };
}
const triggers: Record<string, Definition> = {
  "new_call": {
    key: "new_call",
    noun: "Call",
    display: {
      label: "New Call",
      description:
        "Triggers when a new call record is created. The call may still be queued or processing.",
    },
    operation: {
      perform: perform(async (api) => {
        const page = await api.listCalls({ limit: 100 });
        return page.calls
          .map((call) => core.summary(call, api.environment))
          .toSorted(
            (a, b) => Date.parse(b["created_at"]) - Date.parse(a["created_at"]),
          );
      }),
      sample: { ...core.samples.call, status: "queued" },
      outputFields,
    },
  },
  scenarios: {
    key: "scenarios",
    noun: "Scenario",
    display: {
      label: "List Scenarios",
      description: "Lists scenarios for the scenario dropdown.",
      hidden: true,
    },
    operation: {
      perform: perform(async (api, _bundle) => {
        const result: { id: string; name: string }[] = [];
        let cursor: string | undefined;
        const seen = new Set<string>();
        for (let page = 0; page < 10; page++) {
          // eslint-disable-next-line no-await-in-loop -- Scenario pages depend on the preceding opaque cursor.
          const data: core.ValidatedScenarioList = await api.scenarios(cursor);
          result.push(
            ...data.scenarios.map((s) => ({ id: s.id, name: s.name })),
          );
          if (!data["next_cursor"]) break;
          if (seen.has(data["next_cursor"]))
            throw new core.SarjError("invalid_cursor");
          seen.add(data["next_cursor"]);
          cursor = data["next_cursor"];
        }
        return result;
      }),
      sample: {
        id: "00000000-0000-4000-8000-000000000002",
        name: "Synthetic scenario",
      },
      outputFields: [
        { key: "id", label: "Scenario ID" },
        { key: "name", label: "Name" },
      ],
    },
  },
};
const legacyKeys: Record<OperationKey, string | undefined> = {
  "call_completed": undefined,
  "cancel_call": undefined,
  "find_calls": undefined,
  "place_call": undefined,
  "report_ready": undefined,
  "reschedule_call": undefined,
  "get_call": "call",
  "get_transcript": "transcript",
  "get_analysis": "analysis",
};
const searches: Record<string, Definition> = {};
const creates: Record<string, Definition> = {};
for (const op of core.operations) {
  if (op.kind === "trigger") {
    triggers[op.key] = {
      key: op.key,
      noun: "Call",
      display: { label: op.label.en, description: op.help.en },
      operation: {
        perform: perform(async (api, bundle, z) => {
          const { items, truncated } = await core.poll(
            api,
            op.key === "call_completed" ? "completed" : "report",
          );
          if (truncated)
            z.console.log(
              "Sarj polling window reached its bound; reconcile older calls in the dashboard or use Find Calls.",
            );
          return items;
        }),
        sample: op.sample,
        outputFields,
      },
    };
    continue;
  }
  if (op.key === "call_completed" || op.key === "report_ready") continue;
  const operationKey = op.key;
  const key = legacyKeys[op.key] ?? op.key;
  const search = op.kind === "search";
  const sample =
    op.key === "find_calls"
      ? { ...core.samples.call, "next_cursor": null }
      : op.sample;
  const definition = {
    key,
    noun: "Call",
    display: { label: op.label.en, description: op.help.en },
    operation: {
      inputFields: op.fields.map(inputField),
      sample,
      outputFields:
        op.key === "find_calls"
          ? [...outputFields, { key: "next_cursor", label: "Next Cursor" }]
          : [{ key: "id", label: "Call ID", type: "string" }],
      perform: perform(async (api, bundle) => {
        if (op.key === "find_calls") {
          const data = await api.listCalls(core.listInput(bundle.inputData));
          return data.calls.map((call) => ({
            ...core.summary(call, api.environment),
            "next_cursor": data["next_cursor"] ?? null,
          }));
        }
        let data;
        try {
          data = await core.execute(api, operationKey, bundle.inputData);
        } catch (error) {
          if (search && error instanceof core.SarjError && error.status === 404)
            return [];
          throw error;
        }
        if (!search) return data;
        const id =
          "id" in data
            ? data.id
            : "call_id" in data
              ? data["call_id"]
              : undefined;
        if (id === undefined) throw new core.SarjError("invalid_response");
        return [{ ...data, id }];
      }, !search),
    },
  };
  (search ? searches : creates)[key] = definition;
}
const app = {
  version,
  platformVersion: platform.version,
  flags: { cleanInputData: false },
  authentication: {
    type: "custom",
    fields: [
      {
        key: "connectionName",
        label: "Connection Name",
        type: "string",
        required: true,
        helpText:
          "Enter a label for this connection, such as your [Sarj organization](https://platform.sarj.ai/) name. This label is not sent to Sarj and does not change permissions. Do not enter a password or API key here.",
      },
      {
        key: "apiKey",
        label: "API Key",
        type: "password",
        required: true,
        helpText:
          "Use a production organization-scoped key from [Sarj API Keys](https://platform.sarj.ai/api-keys). Reads need calls:read, call actions additionally need calls:write, and the optional scenario dropdown needs scenarios:read. Select only needed scopes. Zapier receives the data you read. Call creation can incur telephone charges.",
      },
    ],
    test: perform(async (api) => api.testAuth()),
    connectionLabel: "{{connectionName}}",
  },
  triggers,
  searches,
  creates,
} as const;

export default app;
