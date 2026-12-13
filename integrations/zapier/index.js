const platform = require("zapier-platform-core");
const core = require("./lib/core");
const { version } = require("./package.json");

function client(z, bundle) {
  return new core.SarjClient({
    apiKey: bundle.authData.apiKey,
    environment: bundle.authData.environment,
    transport: async (request) => {
      const response = await z.request({
        url: request.url,
        method: request.method,
        headers: request.headers,
        ...(request.body === undefined ? {} : { body: request.body }),
        redirect: "manual",
        skipThrowForStatus: true,
      });
      let body = null;
      try {
        body = response.json;
      } catch {
        /* Shared client returns a safe malformed-response error. */
      }
      return {
        status: response.status,
        body,
        retryAfter: response.headers.get
          ? response.headers.get("retry-after")
          : response.headers["retry-after"],
      };
    },
  });
}
function perform(fn, write = false) {
  return async (z, bundle) => {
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
      // An ambiguous create must stop for reconciliation, including on transport or malformed-success failures.
      throw new z.errors.Error(
        message,
        error.reconcile ? "ReconcileCreate" : error.type,
        error.status || 400,
      );
    }
  };
}
function inputField(field) {
  return {
    key: field.key,
    label: field.label.en,
    type:
      { datetime: "datetime", integer: "integer", json: "text" }[field.type] ||
      "string",
    required: field.required === true,
    helpText: field.help.en,
    ...(field.choices ? { choices: field.choices } : {}),
    ...(field.dynamic
      ? {
          dynamic:
            field.dynamic === "scenarios"
              ? "scenarios.id.name"
              : "new_call.id.id",
        }
      : {}),
  };
}
const outputFields = Object.entries(core.samples.call).map(([key, value]) => ({
  key,
  label: key
    .split("_")
    .map((x) => x[0].toUpperCase() + x.slice(1))
    .join(" "),
  type:
    key === "created_at"
      ? "datetime"
      : typeof value === "number"
        ? "number"
        : "string",
}));
const triggers = {
  // Keep the existing event and search keys so private 1.0.1 Zaps retain their semantics.
  new_call: {
    key: "new_call",
    noun: "Call",
    display: {
      label: "New Call",
      description:
        "Triggers when a new call record is created. The call may still be queued or processing.",
    },
    operation: {
      perform: perform(async (api) =>
        (await api.listCalls({ limit: 100 })).calls
          .map((call) => core.summary(call, api.environment))
          .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)),
      ),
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
      perform: perform(async (api, bundle) => {
        const result = [];
        let cursor;
        const seen = new Set();
        for (let page = 0; page < 10; page++) {
          const data = await api.scenarios(cursor);
          result.push(
            ...data.scenarios.map((s) => ({ id: s.id, name: s.name })),
          );
          if (!data.next_cursor) break;
          if (seen.has(data.next_cursor))
            throw new core.SarjError("invalid_cursor");
          seen.add(data.next_cursor);
          cursor = data.next_cursor;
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
const searches = {};
const creates = {};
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
              "Sarj polling window reached its bound; use a dashboard webhook or reconcile older calls.",
            );
          return items;
        }),
        sample: op.sample,
        outputFields,
      },
    };
    continue;
  }
  const key =
    {
      get_call: "call",
      get_transcript: "transcript",
      get_analysis: "analysis",
    }[op.key] || op.key;
  const search = op.kind === "search";
  const sample =
    op.key === "find_calls"
      ? { ...core.samples.call, next_cursor: null }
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
        let data;
        try {
          data = await core.execute(api, op.key, bundle.inputData);
        } catch (error) {
          if (search && error instanceof core.SarjError && error.status === 404)
            return [];
          throw error;
        }
        if (op.key === "find_calls")
          return data.calls.map((call) => ({
            ...core.summary(call, api.environment),
            next_cursor: data.next_cursor ?? null,
          }));
        return search ? [{ ...data, id: data.id || data.call_id }] : data;
      }, !search),
    },
  };
  (search ? searches : creates)[key] = definition;
}
module.exports = {
  version,
  platformVersion: platform.version,
  flags: { cleanInputData: false },
  authentication: {
    type: "custom",
    fields: [
      {
        key: "environment",
        label: "Environment",
        type: "string",
        required: true,
        choices: { production: "Production", dev: "Dev", preview: "Preview" },
        helpText:
          "Select the environment that issued the key: [Production](https://platform.sarj.ai/api-keys), [Dev](https://dev.platform.sarj.ai/api-keys), or [Preview](https://preview.platform.sarj.ai/api-keys). Public launch requires production endpoints.",
      },
      {
        key: "apiKey",
        label: "API Key",
        type: "password",
        required: true,
        helpText:
          "Use an organization-scoped key from [Sarj API Keys](https://platform.sarj.ai/api-keys). Reads need calls:read, call actions need calls:write, and the scenario dropdown needs scenarios:read. Select only needed scopes. Zapier receives the data you read.",
      },
    ],
    test: perform((api) => api.testAuth()),
    connectionLabel: "{{environment}}",
  },
  triggers,
  searches,
  creates,
};
