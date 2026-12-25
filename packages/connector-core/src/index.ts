import { z } from "zod";

import type {
  CallSummary,
  CreateCallRequest,
  RescheduleCallRequest,
} from "./api-types";
import { nativeTransport } from "./clients/native-transport";
import type { Transport } from "./transport";
export type * from "./api-types";
export {
  operations,
  samples,
  fields,
  errors,
  terminalStatuses,
  ambiguousCreateHelp,
} from "./operations";
import { errors } from "./operations";

export const environments = {
  production: {
    api: "https://platform-api.sarj.ai/api/v1",
    app: "https://platform.sarj.ai",
  },
  dev: {
    api: "https://voice-api-dev.sarj.ai/api/v1",
    app: "https://dev.platform.sarj.ai",
  },
  preview: {
    api: "https://voice-api-preview.sarj.ai/api/v1",
    app: "https://preview.platform.sarj.ai",
  },
} as const;
export type Environment = keyof typeof environments;
export type JsonObject = Record<string, unknown>;
export type { Request, Transport } from "./transport";
const REQUEST_TIMEOUT_MS = 12_000;
const ObjectSchema = z.record(z.string(), z.unknown());
const TextSchema = z.string();
const CallIdSchema = z.uuid().brand<"ConnectorCallId">();
const TimestampSchema = z.iso.datetime({ offset: true });
const PhoneSchema = z
  .string()
  .regex(/^\+[1-9]\d{7,14}$/)
  .refine((value) => !value.startsWith("+9660"));
const StatusSchema = z.enum([
  "queued",
  "in_progress",
  "transferring",
  "transferred",
  "completed",
  "timeout",
  "user_rejected",
  "max_duration_reached",
  "failed",
  "ringing",
  "voicemail",
  "dialing",
  "cancelled",
  "expired",
  "scheduled",
]);
const TerminalStatusSchema = z.enum([
  "cancelled",
  "completed",
  "expired",
  "failed",
  "max_duration_reached",
  "timeout",
  "user_rejected",
  "voicemail",
]);
const QueryValueSchema = z.union([z.string(), z.number(), z.boolean()]);
const EventIdSchema = z.string().min(1).max(200).brand<"ConnectorEventId">();
const WebhookSchema = z.object({
  "event_type": z.enum(["call.ended", "call.report_generated"]),
  "event_id": EventIdSchema,
  "call_id": CallIdSchema,
  "occurred_at": TimestampSchema,
  data: ObjectSchema,
});
const CursorSchema = z.string().max(128);
const ScenarioCursorSchema = z.string().max(512);
const EnvironmentSchema = z.enum(["production", "dev", "preview"]);
const ConfigurationSchema = z.object({
  apiKey: z
    .string()
    .max(8192)
    .regex(/^[A-Za-z0-9\-._~+/]+=*$/),
  environment: EnvironmentSchema.optional(),
});
const CallSummarySchema = z.looseObject({
  id: CallIdSchema,
  "created_at": TimestampSchema,
  status: StatusSchema.nullish().default(null),
  duration: z.number().nonnegative().nullish().default(null),
  outcome: z.enum(["success", "failure", "error"]).nullish().default(null),
  "scenario_id": z.uuid().nullish().default(null),
  direction: z.enum(["inbound", "outbound"]).nullish().default(null),
  "started_at": TimestampSchema.nullish().default(null),
  "ended_at": TimestampSchema.nullish().default(null),
});
const CallListSchema = z.looseObject({
  calls: z.array(CallSummarySchema).max(100),
  "next_cursor": CursorSchema.nullish().default(null),
});
const DetailSchema = z.looseObject({
  id: CallIdSchema,
  report: z.unknown().optional(),
});
const CallPayloadSchema = z.looseObject({ id: CallIdSchema });
const TranscriptSchema = z.looseObject({
  "call_id": CallIdSchema,
  turns: z.array(z.unknown()).optional(),
});
const AnalysisSchema = z.looseObject({ "call_id": CallIdSchema });
const ScenarioListSchema = z.looseObject({
  scenarios: z
    .array(z.looseObject({ id: z.uuid(), name: z.string() }))
    .max(100),
  "next_cursor": ScenarioCursorSchema.nullish().default(null),
});
export type ValidatedCallList = z.output<typeof CallListSchema>;
export type ValidatedCallDetail = z.output<typeof DetailSchema>;
export type CallPayload = z.output<typeof CallPayloadSchema>;
type TranscriptPayload = z.output<typeof TranscriptSchema>;
type AnalysisPayload = z.output<typeof AnalysisSchema>;
export type ValidatedScenarioList = z.output<typeof ScenarioListSchema>;
type Method = "GET" | "POST";

export class SarjError extends Error {
  readonly type: string;
  readonly status: number;
  readonly requestId: string | undefined;
  readonly reconcile: boolean;
  readonly retryAfter: number;
  constructor(
    type: string,
    status = 0,
    requestId?: string,
    reconcile = false,
    retryAfter = 60,
  ) {
    super(
      reconcile
        ? "Call creation may have succeeded. Reconcile recent calls in Sarj before retrying; an automatic retry can place another call."
        : (errors[type]?.en ??
            "Sarj could not complete the request. Use its request ID when contacting support."),
    );
    this.name = "SarjError";
    this.type = type;
    this.status = status;
    this.requestId = requestId;
    this.reconcile = reconcile;
    this.retryAfter = retryAfter;
  }
}
export function object(value: unknown) {
  return ObjectSchema.safeParse(value).success;
}
export function callId(value: unknown): string {
  const parsed = CallIdSchema.safeParse(value);
  if (!parsed.success) throw new SarjError("invalid_call_id");
  return parsed.data.toLowerCase();
}
function timestamp(value: unknown): string {
  const parsed = TimestampSchema.safeParse(value);
  if (!parsed.success) throw new SarjError("invalid_datetime");
  return parsed.data;
}
function integer(value: unknown, max: number, fallback: number): number {
  if (value === undefined || value === "") return fallback;
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 1 || n > max)
    throw new SarjError("invalid_limit");
  return n;
}
export function variables(value: unknown): JsonObject {
  if (value === undefined || value === "") return {};
  let parsed: unknown = value;
  const text = TextSchema.safeParse(value);
  if (text.success) {
    try {
      parsed = JSON.parse(text.data);
    } catch {
      throw new SarjError("invalid_variables");
    }
  }
  const result = ObjectSchema.safeParse(parsed);
  if (!result.success) throw new SarjError("invalid_variables");
  return result.data;
}
export function schedule(value: unknown, now = Date.now()): string {
  const result = timestamp(value);
  const difference = Date.parse(result) - now;
  if (difference < 600_000 || difference > 30 * 86_400_000)
    throw new SarjError("invalid_schedule_time");
  return result;
}
export function createInput(
  input: JsonObject,
  now = Date.now(),
): CreateCallRequest {
  const phone = PhoneSchema.safeParse(input["phone_number"]);
  if (!phone.success) throw new SarjError("invalid_phone");
  const body: CreateCallRequest = {
    "scenario_id": callId(input["scenario_id"]),
    "phone_number": phone.data,
    variables: variables(input["variables"]),
  };
  const policy = TextSchema.nullish().safeParse(input["schedule_config_id"]);
  if (!policy.success) throw new SarjError("validation_error");
  if (policy.data !== undefined) body["schedule_config_id"] = policy.data;
  if (input["language"] !== undefined && input["language"] !== "") {
    if (
      input["language"] !== "ar" &&
      input["language"] !== "en" &&
      input["language"] !== "ur"
    )
      throw new SarjError("invalid_language");
    body.language = input["language"];
  }
  if (
    input["scheduled_at"] !== undefined &&
    input["scheduled_at"] !== null &&
    input["scheduled_at"] !== ""
  )
    body["scheduled_at"] = schedule(input["scheduled_at"], now);
  return body;
}
export interface ListInput extends JsonObject {
  limit?: number;
  cursor?: string;
  "scenario_id"?: string;
  status?: string;
  "created_from"?: string;
  "created_to"?: string;
}
export function listInput(input: JsonObject): ListInput {
  const result: Record<string, string | number> = {
    limit: integer(input["limit"], 100, 100),
  };
  if (input["scenario_id"] !== undefined && input["scenario_id"] !== "")
    result["scenario_id"] = callId(input["scenario_id"]);
  if (input["status"] !== undefined && input["status"] !== "") {
    const status = StatusSchema.safeParse(input["status"]);
    if (!status.success) throw new SarjError("invalid_status");
    result["status"] = status.data;
  }
  for (const key of ["created_from", "created_to"])
    if (input[key] !== undefined && input[key] !== "")
      result[key] = timestamp(input[key]);
  if (input["cursor"] !== undefined && input["cursor"] !== "") {
    const parsed = CursorSchema.safeParse(input["cursor"]);
    if (!parsed.success) throw new SarjError("invalid_cursor");
    result["cursor"] = parsed.data;
  }

  if (
    result["created_from"] !== undefined &&
    result["created_to"] !== undefined &&
    Date.parse(String(result["created_from"])) >=
      Date.parse(String(result["created_to"]))
  )
    throw new SarjError("invalid_datetime");
  return result;
}
export function summary(
  call: unknown,
  environment: Environment = "production",
) {
  const parsed = CallSummarySchema.safeParse(call);
  if (!parsed.success) throw new SarjError("invalid_response");
  const value = parsed.data;
  return {
    id: value.id,
    "created_at": value["created_at"],
    status: value.status,
    duration: value.duration,
    outcome: value.outcome,
    "call_url": `${environments[environment].app}/calls?callId=${value.id}`,
  };
}
export interface CallReader {
  readonly environment: Environment;
  listCalls: (input?: ListInput) => Promise<ValidatedCallList>;
  getCall: (id: string) => Promise<ValidatedCallDetail>;
  transcript: (id: string) => Promise<TranscriptPayload>;
  analysis: (id: string) => Promise<AnalysisPayload>;
}
export interface CallWriter {
  placeCall: (input: CreateCallRequest) => Promise<CallPayload>;
  cancelCall: (id: string) => Promise<CallPayload>;
  rescheduleCall: (
    id: string,
    input: RescheduleCallRequest,
  ) => Promise<CallPayload>;
}
export interface ScenarioReader {
  scenarios: (cursor?: string) => Promise<ValidatedScenarioList>;
}
export interface ConnectionCheck {
  testAuth: () => Promise<{ environment: Environment }>;
}
export class SarjClient
  implements CallReader, CallWriter, ScenarioReader, ConnectionCheck
{
  readonly environment: Environment;
  readonly #apiKey: string;
  readonly #transport: Transport;
  constructor(options: {
    apiKey: string;
    environment?: string;
    transport?: Transport;
  }) {
    const parsed = configuration(options);
    this.environment = parsed.environment ?? "production";
    this.#apiKey = parsed.apiKey;
    this.#transport = options.transport ?? nativeTransport;
  }
  async #request(
    path: string,
    method: Method = "GET",
    query: Record<string, unknown> = {},
    body?: unknown,
  ): Promise<JsonObject> {
    const url = new URL(environments[this.environment].api + path);
    for (const [key, value] of Object.entries(query))
      if (value !== undefined && value !== null && value !== "")
        url.searchParams.set(key, QueryValueSchema.parse(value).toString());
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    const create = method === "POST" && path === "/calls";
    let response: Awaited<ReturnType<Transport>>;
    try {
      response = await this.#transport({
        url: url.href,
        method,
        headers: {
          Authorization: `Bearer ${this.#apiKey}`,
          Accept: "application/json",
          ...(!(body === undefined) && { "Content-Type": "application/json" }),
        },
        ...(!(body === undefined) && { body: JSON.stringify(body) }),
        signal: controller.signal,
        redirect: "manual",
      });
    } catch {
      throw new SarjError("network_error", 0, undefined, create);
    } finally {
      clearTimeout(timer);
    }
    const envelope = ObjectSchema.safeParse(response.body).data ?? {};
    const meta = ObjectSchema.safeParse(envelope["meta"]).data ?? {};
    const requestId = CallIdSchema.safeParse(meta["request_id"]).data;
    if (response.status < 200 || response.status >= 300) {
      const error = ObjectSchema.safeParse(envelope["error"]).data ?? {};

      const type =
        TextSchema.safeParse(error["type"]).success &&
        Object.hasOwn(errors, TextSchema.parse(error["type"]))
          ? TextSchema.parse(error["type"])
          : ({
              401: "unauthorized",
              403: "forbidden",
              404: "not_found",
              429: "rate_limited",
            }[response.status] ?? "request_failed");
      throw new SarjError(
        type,
        response.status,
        requestId,
        create &&
          (response.status >= 500 ||
            response.status === 408 ||
            (response.status >= 300 && response.status < 400)),
        integerRetry(response.retryAfter),
      );
    }
    const data = ObjectSchema.safeParse(envelope["data"]);
    if (!data.success)
      throw new SarjError(
        "invalid_response",
        response.status,
        requestId,
        create,
      );
    return data.data;
  }

  async testAuth(): Promise<{ environment: Environment }> {
    await this.listCalls({ limit: 1 });
    return { environment: this.environment };
  }
  async listCalls(input: ListInput = {}): Promise<ValidatedCallList> {
    const data = await this.#request("/calls", "GET", listInput(input));
    const parsed = CallListSchema.safeParse(data);
    if (!parsed.success) throw new SarjError("invalid_response");
    return parsed.data;
  }
  async scenarios(cursor?: string): Promise<ValidatedScenarioList> {
    if (cursor !== undefined && !ScenarioCursorSchema.safeParse(cursor).success)
      throw new SarjError("invalid_cursor");
    const data = await this.#request("/scenarios", "GET", {
      limit: 100,
      cursor,
    });
    const parsed = ScenarioListSchema.safeParse(data);
    if (!parsed.success) throw new SarjError("invalid_response");
    return parsed.data;
  }
  async getCall(id: string): Promise<ValidatedCallDetail> {
    return this.#identified(id, "", "id", DetailSchema);
  }
  async transcript(id: string): Promise<TranscriptPayload> {
    return this.#identified(id, "/transcript", "call_id", TranscriptSchema);
  }
  async analysis(id: string): Promise<AnalysisPayload> {
    return this.#identified(id, "/analysis", "call_id", AnalysisSchema);
  }
  async #identified<T>(
    id: string,
    suffix: string,
    key: string,
    schema: z.ZodType<T>,
  ): Promise<T> {
    const selected = callId(id);
    const data = await this.#request(`/calls/${selected}${suffix}`);
    if (data[key] !== selected) throw new SarjError("mismatched_call");
    const parsed = schema.safeParse(data);
    if (!parsed.success) throw new SarjError("invalid_response");
    return parsed.data;
  }
  async placeCall(input: CreateCallRequest): Promise<CallPayload> {
    const data = await this.#request("/calls", "POST", {}, createInput(input));
    const parsed = CallPayloadSchema.safeParse(data);
    if (!parsed.success)
      throw new SarjError("invalid_response", 202, undefined, true);
    return parsed.data;
  }

  async cancelCall(id: string): Promise<CallPayload> {
    return this.#identifiedWrite(`/calls/${callId(id)}/cancel`);
  }
  async rescheduleCall(
    id: string,
    input: RescheduleCallRequest,
  ): Promise<CallPayload> {
    return this.#identifiedWrite(`/calls/${callId(id)}/reschedule`, {
      "scheduled_at": schedule(input["scheduled_at"]),
    });
  }
  async #identifiedWrite(path: string, body?: unknown): Promise<CallPayload> {
    const data = await this.#request(path, "POST", {}, body);
    const parsed = CallPayloadSchema.safeParse(data);
    if (!parsed.success) throw new SarjError("invalid_response");
    return parsed.data;
  }
}
function integerRetry(value: string | null | undefined): number {
  const seconds = Number(value);
  if (value && Number.isFinite(seconds) && seconds > 0)
    return Math.min(3600, Math.ceil(seconds));
  const delay = value
    ? Math.ceil((Date.parse(value) - Date.now()) / 1000)
    : NaN;
  return Number.isFinite(delay) && delay > 0 ? Math.min(3600, delay) : 60;
}
export type PollKind = "completed" | "report";
export function isFinal(call: Pick<CallSummary, "status">): boolean {
  return TerminalStatusSchema.safeParse(call.status).success;
}
export function reportReady(call: { report?: unknown }): boolean {
  return call.report != null;
}
export async function poll(
  client: CallReader,
  kind: PollKind,
  options: { maxPages?: number; reportLimit?: number } = {},
) {
  const maxPages = integer(options.maxPages, 5, 3);
  const reportLimit = integer(options.reportLimit, 50, 20);
  const calls: z.output<typeof CallSummarySchema>[] = [];
  const cursors = new Set<string>();
  let cursor: string | undefined;
  let truncated = false;
  for (let page = 0; page < maxPages; page++) {
    // eslint-disable-next-line no-await-in-loop -- Each page depends on the preceding opaque cursor.
    const result = await client.listCalls(
      cursor === undefined ? { limit: 100 } : { limit: 100, cursor },
    );
    calls.push(...result.calls);
    if (!result["next_cursor"]) break;
    if (cursors.has(result["next_cursor"]))
      throw new SarjError("invalid_cursor");
    cursors.add(result["next_cursor"]);
    cursor = result["next_cursor"];
    truncated = page === maxPages - 1;
  }
  const unique: ValidatedCallList["calls"] = [];
  for (const call of new Map(calls.map((item) => [item.id, item])).values()) {
    if (isFinal(call)) unique.push(call);
  }
  const items: ReturnType<typeof summary>[] = [];
  if (kind === "completed")
    items.push(...unique.map((call) => summary(call, client.environment)));
  else {
    const candidates = unique.filter(
      (c) => c.status === "completed" || c.status === "max_duration_reached",
    );
    if (candidates.length > reportLimit) truncated = true;
    const reports = await readyReports(
      client,
      candidates.slice(0, reportLimit),
    );
    items.push(...reports);
  }
  items.sort(
    (a, b) => Date.parse(b["created_at"]) - Date.parse(a["created_at"]),
  );
  return { items, truncated };
}
export function dedupe<T extends { id: string }>(
  items: readonly T[],
  seen: readonly string[] = [],
  maximum = 5000,
): { items: T[]; seen: string[] } {
  const ids = new Set(seen);
  const output = items.filter((item) => {
    if (ids.has(item.id)) return false;
    ids.add(item.id);
    return true;
  });
  return { items: output, seen: [...ids].slice(-maximum) };
}
export function webhookEvent(value: unknown) {
  const selected = WebhookSchema.safeParse(value);
  if (!selected.success) throw new SarjError("invalid_webhook");
  const data = selected.data;
  const id = callId(data["call_id"]);
  const eventId = EventIdSchema.safeParse(data["event_id"]);
  const payload = ObjectSchema.safeParse(data.data);
  if (!eventId.success || !payload.success)
    throw new SarjError("invalid_webhook");
  const occurredAt = timestamp(data["occurred_at"]);
  if (
    data["event_type"] === "call.ended" &&
    !TerminalStatusSchema.safeParse(payload.data["status"]).success
  )
    throw new SarjError("invalid_webhook");
  return {
    id: eventId.data,
    "call_id": id,
    "event_type": data["event_type"],
    "occurred_at": occurredAt,
    data: payload.data,
  };
}

export async function execute(
  client: CallReader & CallWriter,
  key:
    | "place_call"
    | "cancel_call"
    | "reschedule_call"
    | "get_call"
    | "get_transcript"
    | "get_analysis"
    | "find_calls",
  input: JsonObject,
) {
  switch (key) {
    case "place_call":
      return client.placeCall(createInput(input));
    case "cancel_call":
      return client.cancelCall(callId(input["call_id"]));
    case "reschedule_call":
      return client.rescheduleCall(callId(input["call_id"]), {
        "scheduled_at": schedule(input["scheduled_at"]),
      });
    case "get_call":
      return client.getCall(callId(input["call_id"]));
    case "get_transcript":
      return client.transcript(callId(input["call_id"]));
    case "get_analysis":
      return client.analysis(callId(input["call_id"]));
    case "find_calls":
      return client.listCalls(listInput(input));
    default:
      throw new SarjError("invalid_operation");
  }
}

function configuration(input: unknown) {
  const parsed = ConfigurationSchema.safeParse(input);
  if (parsed.success) return parsed.data;
  const value = ObjectSchema.safeParse(input).data;
  if (
    !EnvironmentSchema.safeParse(value?.["environment"] ?? "production").success
  )
    throw new SarjError("invalid_environment");
  throw new SarjError("invalid_key");
}

async function readyReports(
  client: Pick<CallReader, "getCall" | "environment">,
  candidates: readonly z.output<typeof CallSummarySchema>[],
) {
  const items: ReturnType<typeof summary>[] = [];
  for (const call of candidates) {
    try {
      // eslint-disable-next-line no-await-in-loop -- Read reports sequentially within the bounded per-run API budget.
      const detail = await client.getCall(call.id);
      if (reportReady(detail)) items.push(summary(call, client.environment));
    } catch (error) {
      if (!(error instanceof SarjError && error.status === 404)) throw error;
    }
  }
  return items;
}
