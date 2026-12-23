import { z } from "zod";
const MESSAGES: Readonly<Record<number, string | undefined>> = {
  401: "Sarj rejected the credential. Check or replace the API key.",
  403: "Sarj denied this read. Check calls:read, organization permissions and pilot eligibility.",
  404: "This call is unavailable to the connected account.",
  429: "Sarj rate limit reached. Try again later.",
};
const SUFFIXES = {
  getCall: "",
  getCallTranscript: "/transcript",
  getCallAnalysis: "/analysis",
} as const;

interface sarj_ai {
  "api_key": string;
}
// eslint-disable-next-line @sarj/prefer-zod-infer -- Windmill reflects literal unions into its parameter form.
type Operation =
  | "listCalls"
  | "getCall"
  | "getCallTranscript"
  | "getCallAnalysis";
type Status = z.output<typeof StatusSchema>;
const READ_TIMEOUT_MS = 30_000;
const BASE = "https://platform-api.sarj.ai/api/v1";
const MAX_BYTES = 2 * 1024 * 1024;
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
const CredentialSchema = z.object({
  "api_key": z
    .string()
    .max(8192)
    .regex(/^[A-Za-z0-9\-._~+/]+=*$/),
});
const FiltersSchema = z.object({
  limit: z.number().check(z.int()).min(1).max(100),
  status: StatusSchema.optional(),
  "scenario_id": z.uuid().optional(),
  "created_from": z.iso.datetime({ offset: true }).optional(),
  "created_to": z.iso.datetime({ offset: true }).optional(),
  cursor: z.string().max(128).optional(),
});
const CallIdSchema = z.uuid().brand<"CallId">();
const OperationSchema = z.enum([
  "listCalls",
  "getCall",
  "getCallTranscript",
  "getCallAnalysis",
]);
const EnvelopeSchema = z.object({ data: z.json() });
class ReadError extends Error {
  override name = "ReadError";
}

// eslint-disable-next-line @sarj/sole-export-matches-filename -- Windmill invokes its fixed main signature and resource parameter names.
export async function main(
  auth: sarj_ai,
  operation: Operation = "listCalls",
  call_id?: string,
  limit = 20,
  status?: Status,
  // eslint-disable-next-line @sarj/prefer-nominal-id-types -- Windmill reflects primitive parameter types into its fixed external form.
  scenario_id?: string,
  // eslint-disable-next-line @sarj/no-swap-prone-positional-parameters -- Windmill supplies these named primitive inputs through its fixed positional ABI.
  created_from?: string,
  created_to?: string,
  cursor?: string,
): Promise<unknown> {
  // eslint-disable-next-line @sarj/no-zod-parse-typed-object -- Windmill supplies resource credentials from values outside TypeScript.
  const credential = CredentialSchema.safeParse(auth);
  if (!credential.success)
    throw new ReadError(
      "Provide a raw Sarj calls:read API key in the sarj_ai resource.",
    );
  if (!OperationSchema.safeParse(operation).success)
    throw new ReadError("Choose a supported Sarj read operation.");
  const scenarioId = scenario_id;
  const createdFrom = created_from;
  const createdTo = created_to;
  // eslint-disable-next-line @sarj/no-zod-parse-typed-object -- Windmill supplies these filters from values outside TypeScript.
  const filters = FiltersSchema.safeParse({
    limit,
    status,
    "scenario_id": scenarioId,
    "created_from": createdFrom,
    "created_to": createdTo,
    cursor,
  });
  if (!filters.success)
    throw new ReadError(
      "Use valid call filters, a limit from 1 to 100, UUIDs and ISO 8601 timestamps with a timezone.",
    );
  if (
    created_from !== undefined &&
    created_to !== undefined &&
    Date.parse(created_from) >= Date.parse(created_to)
  )
    throw new ReadError("created_from must be earlier than created_to.");
  const url = new URL(BASE + callPath(operation, call_id));
  if (operation === "listCalls") {
    for (const [key, value] of Object.entries(filters.data)) {
      appendFilter(url, key, value);
    }
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), READ_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${credential.data["api_key"]}`,
        Accept: "application/json",
      },
      redirect: "error",
      cache: "no-store",
      signal: controller.signal,
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new ReadError(statusMessage(response.status));
    }
    return await readPayload(response);
  } catch (error) {
    if (error instanceof ReadError) throw error;
    if (controller.signal.aborted)
      throw new ReadError("Sarj read exceeded its 30-second deadline.");
    throw new ReadError("Sarj read failed. Check connectivity and try again.");
  } finally {
    clearTimeout(timer);
  }
}

function callPath(operation: Operation, id: string | undefined): string {
  if (operation === "listCalls") return "/calls";
  const selected = CallIdSchema.safeParse(id);
  if (!selected.success)
    throw new ReadError("Provide the call UUID returned by listCalls.");

  return `/calls/${encodeURIComponent(selected.data)}${SUFFIXES[operation]}`;
}

function statusMessage(status: number): string {
  return (
    MESSAGES[status] ??
    "Sarj could not complete this read. Check the inputs and try again."
  );
}

async function readPayload(response: Response): Promise<unknown> {
  if (response.body === null)
    throw new ReadError("Sarj returned an empty response.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    if (size > MAX_BYTES)
      throw new ReadError(
        "The response is too large. Narrow the query or use Sarj directly.",
      );
    chunks.push(chunk);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const parsed = EnvelopeSchema.safeParse(
    JSON.parse(new TextDecoder().decode(bytes)),
  );
  if (!parsed.success)
    throw new ReadError("Sarj returned an unexpected response.");
  return parsed.data.data;
}

function appendFilter(
  url: URL,
  key: string,
  value: string | number | undefined,
) {
  if (value !== undefined) url.searchParams.set(key, String(value));
}
