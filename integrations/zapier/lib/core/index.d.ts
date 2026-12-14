// Generated from packages/connector-core; run make build.
import { z } from "zod";
import type { CallSummary, CreateCallRequest, RescheduleCallRequest } from "./api-types";
import type { Transport } from "./transport";
export type * from "./api-types";
export { operations, samples, fields, errors, terminalStatuses, ambiguousCreateHelp, } from "./operations";
export declare const environments: {
    readonly production: {
        readonly api: "https://platform-api.sarj.ai/api/v1";
        readonly app: "https://platform.sarj.ai";
    };
    readonly dev: {
        readonly api: "https://voice-api-dev.sarj.ai/api/v1";
        readonly app: "https://dev.platform.sarj.ai";
    };
    readonly preview: {
        readonly api: "https://voice-api-preview.sarj.ai/api/v1";
        readonly app: "https://preview.platform.sarj.ai";
    };
};
export type Environment = keyof typeof environments;
export type JsonObject = Record<string, unknown>;
export type { Request, Transport } from "./transport";
declare const CallListSchema: z.ZodObject<{
    calls: z.ZodArray<z.ZodObject<{
        id: z.core.$ZodBranded<z.ZodUUID, "ConnectorCallId", "out">;
        created_at: z.ZodISODateTime;
        status: z.ZodDefault<z.ZodOptional<z.ZodNullable<z.ZodEnum<{
            cancelled: "cancelled";
            completed: "completed";
            dialing: "dialing";
            expired: "expired";
            failed: "failed";
            in_progress: "in_progress";
            max_duration_reached: "max_duration_reached";
            queued: "queued";
            ringing: "ringing";
            scheduled: "scheduled";
            timeout: "timeout";
            transferred: "transferred";
            transferring: "transferring";
            user_rejected: "user_rejected";
            voicemail: "voicemail";
        }>>>>;
        duration: z.ZodDefault<z.ZodOptional<z.ZodNullable<z.ZodNumber>>>;
        outcome: z.ZodDefault<z.ZodOptional<z.ZodNullable<z.ZodEnum<{
            error: "error";
            failure: "failure";
            success: "success";
        }>>>>;
        scenario_id: z.ZodDefault<z.ZodOptional<z.ZodNullable<z.ZodUUID>>>;
        direction: z.ZodDefault<z.ZodOptional<z.ZodNullable<z.ZodEnum<{
            inbound: "inbound";
            outbound: "outbound";
        }>>>>;
        started_at: z.ZodDefault<z.ZodOptional<z.ZodNullable<z.ZodISODateTime>>>;
        ended_at: z.ZodDefault<z.ZodOptional<z.ZodNullable<z.ZodISODateTime>>>;
    }, z.core.$loose>>;
    next_cursor: z.ZodDefault<z.ZodOptional<z.ZodNullable<z.ZodString>>>;
}, z.core.$loose>;
declare const DetailSchema: z.ZodObject<{
    id: z.core.$ZodBranded<z.ZodUUID, "ConnectorCallId", "out">;
    report: z.ZodOptional<z.ZodUnknown>;
}, z.core.$loose>;
declare const CallPayloadSchema: z.ZodObject<{
    id: z.core.$ZodBranded<z.ZodUUID, "ConnectorCallId", "out">;
}, z.core.$loose>;
declare const TranscriptSchema: z.ZodObject<{
    call_id: z.core.$ZodBranded<z.ZodUUID, "ConnectorCallId", "out">;
    turns: z.ZodOptional<z.ZodArray<z.ZodUnknown>>;
}, z.core.$loose>;
declare const AnalysisSchema: z.ZodObject<{
    call_id: z.core.$ZodBranded<z.ZodUUID, "ConnectorCallId", "out">;
}, z.core.$loose>;
declare const ScenarioListSchema: z.ZodObject<{
    scenarios: z.ZodArray<z.ZodObject<{
        id: z.ZodUUID;
        name: z.ZodString;
    }, z.core.$loose>>;
    next_cursor: z.ZodDefault<z.ZodOptional<z.ZodNullable<z.ZodString>>>;
}, z.core.$loose>;
export type ValidatedCallList = z.output<typeof CallListSchema>;
export type ValidatedCallDetail = z.output<typeof DetailSchema>;
export type CallPayload = z.output<typeof CallPayloadSchema>;
type TranscriptPayload = z.output<typeof TranscriptSchema>;
type AnalysisPayload = z.output<typeof AnalysisSchema>;
export type ValidatedScenarioList = z.output<typeof ScenarioListSchema>;
export declare class SarjError extends Error {
    readonly type: string;
    readonly status: number;
    readonly requestId: string | undefined;
    readonly reconcile: boolean;
    readonly retryAfter: number;
    constructor(type: string, status?: number, requestId?: string, reconcile?: boolean, retryAfter?: number);
}
export declare function object(value: unknown): boolean;
export declare function callId(value: unknown): string;
export declare function variables(value: unknown): JsonObject;
export declare function schedule(value: unknown, now?: number): string;
export declare function createInput(input: JsonObject, now?: number): CreateCallRequest;
export interface ListInput extends JsonObject {
    limit?: number;
    cursor?: string;
    "scenario_id"?: string;
    status?: string;
    "created_from"?: string;
    "created_to"?: string;
}
export declare function listInput(input: JsonObject): ListInput;
export declare function summary(call: unknown, environment?: Environment): {
    id: string & z.$brand<"ConnectorCallId">;
    created_at: string;
    status: "cancelled" | "completed" | "dialing" | "expired" | "failed" | "in_progress" | "max_duration_reached" | "queued" | "ringing" | "scheduled" | "timeout" | "transferred" | "transferring" | "user_rejected" | "voicemail" | null;
    duration: number | null;
    outcome: "error" | "failure" | "success" | null;
    call_url: string;
};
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
    rescheduleCall: (id: string, input: RescheduleCallRequest) => Promise<CallPayload>;
}
export interface ScenarioReader {
    scenarios: (cursor?: string) => Promise<ValidatedScenarioList>;
}
export interface ConnectionCheck {
    testAuth: () => Promise<{
        environment: Environment;
    }>;
}
export declare class SarjClient implements CallReader, CallWriter, ScenarioReader, ConnectionCheck {
    #private;
    readonly environment: Environment;
    constructor(options: {
        apiKey: string;
        environment?: string;
        transport?: Transport;
    });
    testAuth(): Promise<{
        environment: Environment;
    }>;
    listCalls(input?: ListInput): Promise<ValidatedCallList>;
    scenarios(cursor?: string): Promise<ValidatedScenarioList>;
    getCall(id: string): Promise<ValidatedCallDetail>;
    transcript(id: string): Promise<TranscriptPayload>;
    analysis(id: string): Promise<AnalysisPayload>;
    placeCall(input: CreateCallRequest): Promise<CallPayload>;
    cancelCall(id: string): Promise<CallPayload>;
    rescheduleCall(id: string, input: RescheduleCallRequest): Promise<CallPayload>;
}
export type PollKind = "completed" | "report";
export declare function isFinal(call: Pick<CallSummary, "status">): boolean;
export declare function reportReady(call: {
    report?: unknown;
}): boolean;
export declare function poll(client: CallReader, kind: PollKind, options?: {
    maxPages?: number;
    reportLimit?: number;
}): Promise<{
    items: {
        id: string & z.$brand<"ConnectorCallId">;
        created_at: string;
        status: "cancelled" | "completed" | "dialing" | "expired" | "failed" | "in_progress" | "max_duration_reached" | "queued" | "ringing" | "scheduled" | "timeout" | "transferred" | "transferring" | "user_rejected" | "voicemail" | null;
        duration: number | null;
        outcome: "error" | "failure" | "success" | null;
        call_url: string;
    }[];
    truncated: boolean;
}>;
export declare function dedupe<T extends {
    id: string;
}>(items: readonly T[], seen?: readonly string[], maximum?: number): {
    items: T[];
    seen: string[];
};
export declare function webhookEvent(value: unknown): {
    id: string & z.$brand<"ConnectorEventId">;
    call_id: string;
    event_type: "call.ended" | "call.report_generated";
    occurred_at: string;
    data: Record<string, unknown>;
};
export declare function execute(client: CallReader & CallWriter, key: "place_call" | "cancel_call" | "reschedule_call" | "get_call" | "get_transcript" | "get_analysis" | "find_calls", input: JsonObject): Promise<{
    [x: string]: unknown;
    calls: {
        [x: string]: unknown;
        id: string & z.$brand<"ConnectorCallId">;
        created_at: string;
        status: "cancelled" | "completed" | "dialing" | "expired" | "failed" | "in_progress" | "max_duration_reached" | "queued" | "ringing" | "scheduled" | "timeout" | "transferred" | "transferring" | "user_rejected" | "voicemail" | null;
        duration: number | null;
        outcome: "error" | "failure" | "success" | null;
        scenario_id: string | null;
        direction: "inbound" | "outbound" | null;
        started_at: string | null;
        ended_at: string | null;
    }[];
    next_cursor: string | null;
} | {
    [x: string]: unknown;
    id: string & z.$brand<"ConnectorCallId">;
} | {
    [x: string]: unknown;
    call_id: string & z.$brand<"ConnectorCallId">;
}>;
