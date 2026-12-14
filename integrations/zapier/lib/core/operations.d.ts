// Generated from packages/connector-core; run make build.
import type { TerminalCallStatus } from "./api-types";
export interface Localized {
    en: string;
    ar: string;
}
export interface Field {
    key: string;
    label: Localized;
    help: Localized;
    type: "string" | "datetime" | "integer" | "json";
    required?: boolean;
    dynamic?: "scenarios" | "calls";
    choices?: string[];
}
export type JsonObject = Record<string, unknown>;
export type OperationKey = "call_completed" | "report_ready" | "place_call" | "cancel_call" | "reschedule_call" | "get_call" | "get_transcript" | "get_analysis" | "find_calls";
export interface Operation {
    key: OperationKey;
    kind: "trigger" | "action" | "search";
    label: Localized;
    help: Localized;
    fields: Field[];
    sample: JsonObject;
    method: "GET" | "POST";
    path: string;
    scopes: string[];
}
export declare const terminalStatuses: readonly TerminalCallStatus[];
export declare const ambiguousCreateHelp: Localized;
export declare const fields: {
    readonly call_id: Field;
    readonly scenario_id: Field;
    readonly phone_number: Field;
    readonly variables: Field;
    readonly language: Field;
    readonly scheduled_at: Field;
    readonly limit: Field;
    readonly cursor: Field;
    readonly status: Field;
    readonly created_from: Field;
    readonly created_to: Field;
};
export declare const samples: {
    readonly call: {
        readonly id: "00000000-0000-4000-8000-000000000001";
        readonly created_at: "2026-12-13T10:00:00Z";
        readonly status: "completed";
        readonly duration: 60;
        readonly outcome: null;
        readonly call_url: "https://platform.sarj.ai/calls?callId=00000000-0000-4000-8000-000000000001";
    };
    readonly created: {
        readonly id: "00000000-0000-4000-8000-000000000001";
        readonly status: "queued";
        readonly phone_number: "+966500000000";
        readonly scenario_id: "00000000-0000-4000-8000-000000000002";
        readonly created_at: "2026-12-13T10:00:00Z";
        readonly scheduled_at: null;
        readonly booking_outcome: null;
    };
    readonly transcript: {
        readonly id: "00000000-0000-4000-8000-000000000001";
        readonly call_id: "00000000-0000-4000-8000-000000000001";
        readonly started_at: "2026-12-13T10:00:00Z";
        readonly turns: readonly [];
    };
    readonly analysis: {
        readonly id: "00000000-0000-4000-8000-000000000001";
        readonly call_id: "00000000-0000-4000-8000-000000000001";
        readonly collected_data: null;
        readonly outcome: null;
        readonly agent_outcome: null;
        readonly caller_experience: null;
        readonly flags: readonly [];
        readonly analysis_state: {
            readonly flags: null;
            readonly caller_experience: null;
        };
    };
};
export declare const operations: readonly Operation[];
export declare const errors: Record<string, Localized>;
