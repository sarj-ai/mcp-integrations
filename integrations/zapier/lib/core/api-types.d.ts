// Generated from packages/connector-core; run make build.
export type AgentFailureReason = "comprehension_failure" | "flow_deviation" | "handling_breakdown" | "delivery_friction" | "transfer_trigger_failure" | "fallback_failure" | "termination_failure" | "logging_discrepancy";
export type AgentOutcomeStatus = "helpful" | "not_helpful" | "no_answer";
export type ApiKeyOrganization = {
    "id": string;
    "name": string | null;
};
export type ApiKeyRefusalReason = "api_key_expired" | "api_key_owner_left" | "api_key_owner_lost_permissions";
export type ApiResponse_PublicCall_ = {
    "data": PublicCall;
    "meta": ResponseMeta;
};
export type ApiResponse_PublicCallDetail_ = {
    "data": PublicCallDetail;
    "meta": ResponseMeta;
};
export type CallAnalysisAgentOutcome = {
    "status": AgentOutcomeStatus;
    "reason": string;
    "failure_reasons": Array<AgentFailureReason>;
};
export type CallAnalysisCallerExperience = {
    "sentiment": CallerSentiment;
    "rating": number;
    "rating_rationale": string;
    "purpose": string;
    "purpose_achieved": boolean;
    "purpose_outcome": string;
    "feeling_keywords": Array<string>;
};
export type CallAnalysisData = {
    "call_id": string;
    "collected_data": Record<string, JsonValue> | null;
    "outcome": PublicCallOutcome | null;
    "agent_outcome": CallAnalysisAgentOutcome | null;
    "caller_experience": CallAnalysisCallerExperience | null;
    "flags": Array<CallAnalysisFlag>;
    "analysis_state": CallAnalysisState;
};
export type CallAnalysisFlag = {
    "name": string;
    "priority": FlagPriority;
    "severity": DetectionSeverity;
    "explanation": string;
    "evidence": string;
};
export type CallAnalysisResponse = {
    "data": CallAnalysisData;
    "meta": ResponseMeta;
};
export type CallAnalysisState = {
    "flags": FlagsState | null;
    "caller_experience": ExperienceState | null;
};
export type CallbackOrigin = "customer_requested" | "inferred_follow_up";
export type CallbackVerdict = {
    "origin": CallbackOrigin | null;
    "callback_at": string | null;
    "confidence": number;
    "context_brief": string;
    "matches_tool_capture": boolean | null;
};
export type CallEndedData = {
    "status": TerminalCallStatus;
    "caller_gender"?: Gender | null;
};
export type CallEndedWebhook = {
    "event_id": string;
    "event_type": "call.ended";
    "occurred_at": string;
    "call_id": string;
    "data": CallEndedData;
};
export type CallerSentiment = "positive" | "neutral" | "frustrated" | "angry";
export type CallLimitExceededPayload = {
    "message": string;
    "type": "call_limit_exceeded";
    "phone_number": string;
    "call_limit": number;
};
export type CallListData = {
    "calls": Array<CallSummary>;
    "next_cursor": string | null;
};
export type CallListResponse = {
    "data": CallListData;
    "meta": ResponseMeta;
};
export type CallNotFoundPayload = {
    "message": string;
    "api_key_organization"?: ApiKeyOrganization | null;
    "type": "call_not_found";
    "call_id": string;
};
export type CallNotPendingPayload = {
    "message": string;
    "type": "call_not_pending";
    "status": string | null;
};
export type CallOutcome = {
    "status": CallOutcomeStatus;
    "reason": string;
    "success_criteria"?: Array<SuccessCriteriaResult>;
};
export type CallOutcomeStatus = "success" | "failure" | "error";
export type CallReportGeneratedData = {
    "outcome": CallOutcome;
    "callback"?: CallbackVerdict | null;
};
export type CallReportGeneratedWebhook = {
    "event_id": string;
    "event_type": "call.report_generated";
    "occurred_at": string;
    "call_id": string;
    "data": CallReportGeneratedData;
};
export type CallStatus = "queued" | "in_progress" | "transferring" | "transferred" | "completed" | "timeout" | "user_rejected" | "max_duration_reached" | "failed" | "ringing" | "voicemail" | "dialing" | "cancelled" | "expired" | "scheduled";
export type CallSummary = {
    "id": string;
    "status": CallStatus | null;
    "scenario_id": string | null;
    "direction": PhoneDirection | null;
    "created_at": string;
    "started_at": string | null;
    "ended_at": string | null;
    "duration": number | null;
    "caller_gender"?: Gender | null;
    "outcome": CallOutcomeStatus | null;
};
export type CallTranscriptData = {
    "call_id": string;
    "started_at": string | null;
    "turns": Array<CallTranscriptTurn>;
};
export type CallTranscriptResponse = {
    "data": CallTranscriptData;
    "meta": ResponseMeta;
};
export type CallTranscriptTurn = {
    "role": "user" | "assistant";
    "text": string;
    "timestamp": string | null;
    "offset_ms": number | null;
};
export type ConflictPayload = {
    "message": string;
    "type": "conflict";
    "code": string;
};
export type CreateCallRequest = {
    "phone_number": string;
    "scenario_id": string;
    "variables"?: Record<string, unknown>;
    "language"?: Language;
    "scheduled_at"?: string | null;
    "schedule_config_id"?: string | null;
};
export type CustomScenarioStatus = "active" | "draft" | "archived";
export type DetectionSeverity = "mild" | "moderate" | "severe";
export type ErrorResponse = {
    "error": ValidationErrorPayload | UnauthorizedPayload | ForbiddenPayload | NotFoundPayload | InternalErrorPayload | PhoneNumberBlockedPayload | CallLimitExceededPayload | OutboundCallFailedPayload | ScenarioNotFoundPayload | ScenarioForbiddenPayload | ScenarioInvalidConfigPayload | NoOrganizationPayload | CallNotFoundPayload | OauthInvalidRedirectUriPayload | InvalidScheduleTimePayload | ScheduleConfigNotFoundPayload | CallNotPendingPayload | ConflictPayload;
    "meta": ResponseMeta;
};
export type ExperienceState = "pending" | "assessed" | "insufficient_evidence" | "failed";
export type FieldViolation = {
    "field": string;
    "message": string;
};
export type FlagPriority = "low" | "medium" | "high";
export type FlagsState = "pending" | "evaluated" | "insufficient_evidence" | "failed" | "not_configured" | "switched_off" | "scenario_moved";
export type ForbiddenPayload = {
    "message": string;
    "api_key_organization"?: ApiKeyOrganization | null;
    "type": "forbidden";
};
export type Gender = "male" | "female";
export type InternalErrorPayload = {
    "message": string;
    "type": "internal_error";
};
export type InvalidScheduleTimePayload = {
    "message": string;
    "type": "invalid_schedule_time";
};
export type JsonValue = unknown;
export type Language = "en" | "ar" | "ur";
export type NoOrganizationPayload = {
    "message": string;
    "type": "no_organization";
};
export type NotFoundPayload = {
    "message": string;
    "api_key_organization"?: ApiKeyOrganization | null;
    "type": "not_found";
};
export type OauthInvalidRedirectUriPayload = {
    "message": string;
    "type": "oauth_invalid_redirect_uri";
    "redirect_uri": string;
};
export type OutboundCallFailedPayload = {
    "message": string;
    "type": "outbound_call_failed";
    "reason": string;
};
export type PhoneDirection = "inbound" | "outbound";
export type PhoneNumberBlockedPayload = {
    "message": string;
    "type": "phone_number_blocked";
    "phone_number": string;
};
export type PublicCall = {
    "id": string;
    "status": CallStatus;
    "phone_number": string;
    "scenario_id": string;
    "created_at": string;
    "scheduled_at"?: string | null;
    "booking_outcome"?: "created" | "rescheduled_existing" | "kept_existing" | null;
};
export type PublicCallDetail = {
    "id": string;
    "status"?: CallStatus | null;
    "phone_number"?: string | null;
    "scenario_id"?: string | null;
    "language"?: Language | null;
    "caller_gender"?: Gender | null;
    "direction"?: PhoneDirection | null;
    "variables"?: Record<string, unknown>;
    "duration"?: number | null;
    "recording_url"?: string | null;
    "permanent_recording_url"?: string | null;
    "transcript"?: Array<PublicTranscriptMessage> | null;
    "report"?: PublicCallReport | null;
    "created_at": string;
    "updated_at": string;
    "started_at"?: string | null;
    "ended_at"?: string | null;
    "scheduled_at"?: string | null;
    "is_retry"?: boolean;
    "retry_attempt_number"?: number;
    "root_call_id"?: string | null;
    "next_retry_at"?: string | null;
};
export type PublicCallOutcome = {
    "status": CallOutcomeStatus;
    "reason": string;
    "success_criteria": Array<PublicSuccessCriteriaResult>;
};
export type PublicCallReport = {
    "generated_at": string;
    "outcome": PublicCallOutcome;
};
export type PublicSuccessCriteriaResult = {
    "text": string;
    "achieved": boolean;
    "is_primary": boolean;
};
export type PublicTranscriptMessage = {
    "role": "user" | "assistant";
    "content": string;
};
export type RescheduleCallRequest = {
    "scheduled_at": string;
};
export type ResponseMeta = {
    "request_id"?: string | null;
};
export type ScenarioForbiddenPayload = {
    "message": string;
    "api_key_organization"?: ApiKeyOrganization | null;
    "type": "scenario_forbidden";
    "scenario_id": string;
};
export type ScenarioInvalidConfigPayload = {
    "message": string;
    "type": "scenario_invalid_config";
    "scenario_id": string;
};
export type ScenarioListData = {
    "scenarios": Array<ScenarioSummary>;
    "next_cursor": string | null;
};
export type ScenarioListResponse = {
    "data": ScenarioListData;
    "meta": ResponseMeta;
};
export type ScenarioNotFoundPayload = {
    "message": string;
    "api_key_organization"?: ApiKeyOrganization | null;
    "type": "scenario_not_found";
    "scenario_id": string;
};
export type ScenarioSummary = {
    "id": string;
    "organization_id": string;
    "organization_name": string;
    "name": string;
    "status": CustomScenarioStatus;
    "languages": Array<Language>;
    "updated_at": string | null;
};
export type ScheduleConfigNotFoundPayload = {
    "message": string;
    "api_key_organization"?: ApiKeyOrganization | null;
    "type": "schedule_config_not_found";
    "schedule_config_id": string;
};
export type SuccessCriteriaResult = {
    "text": string;
    "achieved": boolean;
    "is_primary": boolean;
};
export type TerminalCallStatus = "cancelled" | "completed" | "expired" | "failed" | "max_duration_reached" | "timeout" | "user_rejected" | "voicemail";
export type UnauthorizedPayload = {
    "message": string;
    "type": "unauthorized";
    "code"?: ApiKeyRefusalReason | null;
};
export type ValidationErrorPayload = {
    "message": string;
    "type": "validation_error";
    "field_violations": Array<FieldViolation>;
};
