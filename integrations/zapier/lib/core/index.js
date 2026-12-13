// Generated from packages/connector-core; run make build.
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SarjClient = exports.SarjError = exports.environments = exports.ambiguousCreateHelp = exports.terminalStatuses = exports.errors = exports.fields = exports.samples = exports.operations = void 0;
exports.object = object;
exports.callId = callId;
exports.variables = variables;
exports.schedule = schedule;
exports.createInput = createInput;
exports.listInput = listInput;
exports.summary = summary;
exports.isFinal = isFinal;
exports.reportReady = reportReady;
exports.poll = poll;
exports.dedupe = dedupe;
exports.webhookEvent = webhookEvent;
exports.execute = execute;
var operations_1 = require("./operations");
Object.defineProperty(exports, "operations", { enumerable: true, get: function () { return operations_1.operations; } });
Object.defineProperty(exports, "samples", { enumerable: true, get: function () { return operations_1.samples; } });
Object.defineProperty(exports, "fields", { enumerable: true, get: function () { return operations_1.fields; } });
Object.defineProperty(exports, "errors", { enumerable: true, get: function () { return operations_1.errors; } });
Object.defineProperty(exports, "terminalStatuses", { enumerable: true, get: function () { return operations_1.terminalStatuses; } });
Object.defineProperty(exports, "ambiguousCreateHelp", { enumerable: true, get: function () { return operations_1.ambiguousCreateHelp; } });
const operations_2 = require("./operations");
exports.environments = {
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
};
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
class SarjError extends Error {
    type;
    status;
    requestId;
    reconcile;
    retryAfter;
    constructor(type, status = 0, requestId, reconcile = false, retryAfter = 60) {
        super(reconcile
            ? "Call creation may have succeeded. Reconcile recent calls in Sarj before retrying; an automatic retry can place another call."
            : (operations_2.errors[type]?.en ??
                "Sarj could not complete the request. Use its request ID when contacting support."));
        this.type = type;
        this.status = status;
        this.requestId = requestId;
        this.reconcile = reconcile;
        this.retryAfter = retryAfter;
        this.name = "SarjError";
    }
}
exports.SarjError = SarjError;
function object(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}
function callId(value) {
    if (typeof value !== "string" || !uuidPattern.test(value))
        throw new SarjError("invalid_call_id");
    return value.toLowerCase();
}
function timestamp(value) {
    if (typeof value !== "string" ||
        !/T.*(?:Z|[+-]\d{2}:\d{2})$/i.test(value) ||
        !Number.isFinite(Date.parse(value)))
        throw new SarjError("invalid_datetime");
    return value;
}
function integer(value, min, max, fallback) {
    if (value === undefined || value === "")
        return fallback;
    const n = Number(value);
    if (!Number.isInteger(n) || n < min || n > max)
        throw new SarjError("invalid_limit");
    return n;
}
function variables(value) {
    if (value === undefined || value === "")
        return {};
    let parsed = value;
    if (typeof value === "string") {
        try {
            parsed = JSON.parse(value);
        }
        catch {
            throw new SarjError("invalid_variables");
        }
    }
    if (!object(parsed))
        throw new SarjError("invalid_variables");
    return parsed;
}
function schedule(value, now = Date.now()) {
    const result = timestamp(value);
    const difference = Date.parse(result) - now;
    if (difference < 600_000 || difference > 30 * 86400_000)
        throw new SarjError("invalid_schedule_time");
    return result;
}
function createInput(input, now = Date.now()) {
    if (typeof input.phone_number !== "string" ||
        !/^\+[1-9]\d{7,14}$/.test(input.phone_number) ||
        input.phone_number.startsWith("+9660"))
        throw new SarjError("invalid_phone");
    const body = {
        scenario_id: callId(input.scenario_id),
        phone_number: input.phone_number,
        variables: variables(input.variables),
    };
    if (input.language !== undefined && input.language !== "") {
        if (input.language !== "ar" && input.language !== "en")
            throw new SarjError("invalid_language");
        body.language = input.language;
    }
    if (input.scheduled_at !== undefined &&
        input.scheduled_at !== null &&
        input.scheduled_at !== "")
        body.scheduled_at = schedule(input.scheduled_at, now);
    return body;
}
function listInput(input) {
    const result = {
        limit: integer(input.limit, 1, 100, 100),
    };
    if (input.scenario_id)
        result.scenario_id = callId(input.scenario_id);
    if (input.status) {
        if (typeof input.status !== "string" ||
            ![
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
            ].includes(input.status))
            throw new SarjError("invalid_status");
        result.status = input.status;
    }
    for (const key of ["created_from", "created_to"])
        if (input[key])
            result[key] = timestamp(input[key]);
    if (input.cursor) {
        if (typeof input.cursor !== "string" || input.cursor.length > 128)
            throw new SarjError("invalid_cursor");
        result.cursor = input.cursor;
    }
    if (result.created_from &&
        result.created_to &&
        Date.parse(String(result.created_from)) >=
            Date.parse(String(result.created_to)))
        throw new SarjError("invalid_datetime");
    return result;
}
function summary(call, environment = "production") {
    if (!object(call) ||
        typeof call.created_at !== "string" ||
        !Number.isFinite(Date.parse(call.created_at)))
        throw new SarjError("invalid_response");
    const id = callId(call.id);
    return {
        id,
        created_at: call.created_at,
        status: call.status ?? null,
        duration: call.duration ?? null,
        outcome: call.outcome ?? null,
        call_url: `${exports.environments[environment].app}/calls?callId=${id}`,
    };
}
const nativeTransport = async (request) => {
    const response = await fetch(request.url, request);
    let body = null;
    try {
        body = await response.json();
    }
    catch {
        /* The client maps malformed JSON without echoing content. */
    }
    return {
        status: response.status,
        body,
        retryAfter: response.headers.get("retry-after"),
    };
};
class SarjClient {
    environment;
    apiKey;
    transport;
    constructor(options) {
        const environment = options.environment ?? "production";
        if (!Object.hasOwn(exports.environments, environment))
            throw new SarjError("invalid_environment");
        if (typeof options.apiKey !== "string" ||
            !/^[A-Za-z0-9\-._~+/]+=*$/.test(options.apiKey) ||
            options.apiKey.length > 8192)
            throw new SarjError("invalid_key");
        this.environment = environment;
        this.apiKey = options.apiKey;
        this.transport = options.transport ?? nativeTransport;
    }
    async request(path, method = "GET", query = {}, body) {
        const url = new URL(exports.environments[this.environment].api + path);
        for (const [key, value] of Object.entries(query))
            if (value !== undefined && value !== null && value !== "")
                url.searchParams.set(key, String(value));
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 12_000);
        const create = method === "POST" && path === "/calls";
        let response;
        try {
            response = await this.transport({
                url: url.href,
                method,
                headers: {
                    Authorization: `Bearer ${this.apiKey}`,
                    Accept: "application/json",
                    ...(body === undefined ? {} : { "Content-Type": "application/json" }),
                },
                ...(body === undefined ? {} : { body: JSON.stringify(body) }),
                signal: controller.signal,
                redirect: "manual",
            });
        }
        catch {
            throw new SarjError("network_error", 0, undefined, create);
        }
        finally {
            clearTimeout(timer);
        }
        const envelope = object(response.body) ? response.body : {};
        const meta = object(envelope.meta) ? envelope.meta : {};
        const requestId = typeof meta.request_id === "string" && uuidPattern.test(meta.request_id)
            ? meta.request_id
            : undefined;
        if (response.status < 200 || response.status >= 300) {
            const error = object(envelope.error) ? envelope.error : {};
            // Only documented types are exposed; messages can contain private phone numbers or provider content.
            const type = typeof error.type === "string" && Object.hasOwn(operations_2.errors, error.type)
                ? error.type
                : ({
                    401: "unauthorized",
                    403: "forbidden",
                    404: "not_found",
                    429: "rate_limited",
                }[response.status] ?? "request_failed");
            throw new SarjError(type, response.status, requestId, create &&
                (response.status >= 500 ||
                    response.status === 408 ||
                    (response.status >= 300 && response.status < 400)), integerRetry(response.retryAfter));
        }
        if (!object(envelope.data))
            throw new SarjError("invalid_response", response.status, requestId, create);
        return envelope.data;
    }
    async testAuth() {
        await this.listCalls({ limit: 1 });
        return { environment: this.environment };
    }
    async listCalls(input = {}) {
        const data = await this.request("/calls", "GET", listInput(input));
        if (!Array.isArray(data.calls) ||
            !(data.next_cursor === undefined ||
                data.next_cursor === null ||
                typeof data.next_cursor === "string"))
            throw new SarjError("invalid_response");
        data.calls.forEach((call) => summary(call, this.environment));
        return data;
    }
    async scenarios(cursor) {
        if (cursor !== undefined &&
            (typeof cursor !== "string" || cursor.length > 512))
            throw new SarjError("invalid_cursor");
        const data = await this.request("/scenarios", "GET", {
            limit: 100,
            cursor,
        });
        if (!Array.isArray(data.scenarios) ||
            data.scenarios.some((s) => !object(s) || typeof s.name !== "string" || !uuidPattern.test(s.id)))
            throw new SarjError("invalid_response");
        return data;
    }
    async getCall(id) {
        return this.identified(id, "", "id");
    }
    async transcript(id) {
        return this.identified(id, "/transcript", "call_id");
    }
    async analysis(id) {
        return this.identified(id, "/analysis", "call_id");
    }
    async identified(id, suffix, key) {
        id = callId(id);
        const data = await this.request(`/calls/${id}${suffix}`);
        if (data[key] !== id)
            throw new SarjError("mismatched_call");
        return data;
    }
    async placeCall(input) {
        const data = await this.request("/calls", "POST", {}, createInput(input));
        try {
            callId(data.id);
        }
        catch {
            throw new SarjError("invalid_response", 202, undefined, true);
        }
        return data;
    }
    async cancelCall(id) {
        return this.request(`/calls/${callId(id)}/cancel`, "POST");
    }
    async rescheduleCall(id, input) {
        return this.request(`/calls/${callId(id)}/reschedule`, "POST", {}, { scheduled_at: schedule(input.scheduled_at) });
    }
}
exports.SarjClient = SarjClient;
function integerRetry(value) {
    const seconds = Number(value);
    if (value && Number.isFinite(seconds) && seconds > 0)
        return Math.min(3600, Math.ceil(seconds));
    const delay = value
        ? Math.ceil((Date.parse(value) - Date.now()) / 1000)
        : NaN;
    return Number.isFinite(delay) && delay > 0 ? Math.min(3600, delay) : 60;
}
function isFinal(call) {
    return operations_2.terminalStatuses.includes(call.status);
}
function reportReady(call) {
    return call.report != null;
}
async function poll(client, kind, options = {}) {
    const maxPages = integer(options.maxPages, 1, 5, 3);
    const reportLimit = integer(options.reportLimit, 1, 50, 20);
    const calls = [];
    const cursors = new Set();
    let cursor;
    let truncated = false;
    for (let page = 0; page < maxPages; page++) {
        const result = await client.listCalls(cursor === undefined ? { limit: 100 } : { limit: 100, cursor });
        calls.push(...result.calls);
        if (!result.next_cursor)
            break;
        if (cursors.has(result.next_cursor))
            throw new SarjError("invalid_cursor");
        cursors.add(result.next_cursor);
        cursor = result.next_cursor;
        truncated = page === maxPages - 1;
    }
    const unique = [
        ...new Map(calls.map((call) => [call.id, call])).values(),
    ].filter(isFinal);
    const items = [];
    if (kind === "completed")
        items.push(...unique.map((call) => summary(call, client.environment)));
    else {
        // GET /calls omits report; do not infer readiness from final status or an outcome value.
        const candidates = unique.filter((c) => c.status === "completed" || c.status === "max_duration_reached");
        if (candidates.length > reportLimit)
            truncated = true;
        for (const call of candidates.slice(0, reportLimit)) {
            try {
                const detail = await client.getCall(call.id);
                if (reportReady(detail))
                    items.push(summary(call, client.environment));
            }
            catch (error) {
                if (!(error instanceof SarjError && error.status === 404))
                    throw error;
            }
        }
    }
    items.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
    return { items, truncated };
}
function dedupe(items, seen = [], maximum = 5000) {
    const ids = new Set(seen);
    const output = items.filter((item) => {
        if (ids.has(item.id))
            return false;
        ids.add(item.id);
        return true;
    });
    return { items: output, seen: [...ids].slice(-maximum) };
}
function webhookEvent(value) {
    if (!object(value))
        throw new SarjError("invalid_webhook");
    if (value.event_type !== "call.ended" &&
        value.event_type !== "call.report_generated")
        throw new SarjError("unsupported_event");
    const id = callId(value.call_id);
    if (typeof value.event_id !== "string" ||
        !value.event_id ||
        value.event_id.length > 200 ||
        !object(value.data))
        throw new SarjError("invalid_webhook");
    const occurredAt = timestamp(value.occurred_at);
    if (value.event_type === "call.ended" &&
        !operations_2.terminalStatuses.includes(value.data.status))
        throw new SarjError("invalid_webhook");
    return {
        id: value.event_id,
        call_id: id,
        event_type: value.event_type,
        occurred_at: occurredAt,
        data: value.data,
    };
}
async function execute(client, key, input) {
    switch (key) {
        case "place_call":
            return client.placeCall(createInput(input));
        case "cancel_call":
            return client.cancelCall(callId(input.call_id));
        case "reschedule_call":
            return client.rescheduleCall(callId(input.call_id), {
                scheduled_at: schedule(input.scheduled_at),
            });
        case "get_call":
            return client.getCall(callId(input.call_id));
        case "get_transcript":
            return client.transcript(callId(input.call_id));
        case "get_analysis":
            return client.analysis(callId(input.call_id));
        case "find_calls":
            return client.listCalls(listInput(input));
        default:
            throw new SarjError("invalid_operation");
    }
}
