import { z } from "zod";

export const SARJ_READ_TOOL_NAMES = Object.freeze([
  "listCalls",
  "getCall",
  "getCallTranscript",
  "getCallAnalysis",
] as const);

export type SarjReadToolName = (typeof SARJ_READ_TOOL_NAMES)[number];

const ScenarioIdSchema = z.uuid().brand<"SarjScenarioId">();
const OrganizationIdSchema = z.uuid().brand<"SarjOrganizationId">();
const CallIdValueSchema = z.string().brand<"SarjCallId">();
const CallUuidSchema = z.uuid().pipe(CallIdValueSchema);
export const sarjInputSchemas = {
  listCalls: z.strictObject({
    "scenario_id": ScenarioIdSchema.nullable().optional(),
    status: z
      .enum([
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
      ])
      .nullable()
      .optional(),
    "created_from": z.iso
      .datetime({ offset: true })
      .nullable()
      .optional()
      .describe("Inclusive lower creation-time bound."),
    "created_to": z.iso
      .datetime({ offset: true })
      .nullable()
      .optional()
      .describe("Exclusive upper creation-time bound."),
    limit: z
      .number()
      .check(z.int())
      .min(1)
      .max(100)
      .optional()
      .meta({ default: 20 })
      .describe("Number of calls to return; the server defaults to 20."),
    cursor: z.string().max(128).nullable().optional(),
    "organization_id": OrganizationIdSchema.nullable()
      .optional()
      .describe(
        "Organization to act in. Only Sarj super admins can name an organization other than their credential's.",
      ),
  }),
  getCall: z.strictObject({
    "call_id": CallIdValueSchema.describe(
      "Call id (UUID), as returned in the id field.",
    ),
  }),
  getCallTranscript: z.strictObject({ "call_id": CallUuidSchema }),
  getCallAnalysis: z.strictObject({ "call_id": CallUuidSchema }),
} as const;

export type ListCallsInput = z.input<typeof sarjInputSchemas.listCalls>;
export type GetCallInput = z.input<typeof sarjInputSchemas.getCall>;
export type GetCallTranscriptInput = z.input<
  typeof sarjInputSchemas.getCallTranscript
>;
export type GetCallAnalysisInput = z.input<
  typeof sarjInputSchemas.getCallAnalysis
>;
