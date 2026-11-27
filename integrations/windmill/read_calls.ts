/** Read existing Sarj AI call records using a calls:read credential. */
type sarj_ai = { api_key: string };
type Operation =
  "listCalls" | "getCall" | "getCallTranscript" | "getCallAnalysis";
type Status =
  | "queued"
  | "in_progress"
  | "transferring"
  | "transferred"
  | "completed"
  | "timeout"
  | "user_rejected"
  | "max_duration_reached"
  | "failed"
  | "ringing"
  | "voicemail"
  | "dialing"
  | "cancelled"
  | "expired"
  | "scheduled";

const BASE = "https://platform-api.sarj.ai/api/v1";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATUSES: string[] = [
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
];
class ReadError extends Error {}

/**
 * auth: a sarj_ai resource; use a secret-variable reference for api_key.
 * operation: one of four fixed read operations.
 * call_id: required for detail, transcript and analysis; take it from listCalls.
 * created_from/created_to: ISO 8601 timestamps with a timezone; lower inclusive, upper exclusive.
 */
export async function main(
  auth: sarj_ai,
  operation: Operation = "listCalls",
  call_id?: string,
  limit: number = 20,
  status?: Status,
  scenario_id?: string,
  created_from?: string,
  created_to?: string,
  cursor?: string,
): Promise<unknown> {
  if (
    !auth ||
    typeof auth.api_key !== "string" ||
    auth.api_key.length > 8192 ||
    !/^[A-Za-z0-9\-._~+/]+=*$/.test(auth.api_key)
  ) {
    throw new ReadError(
      "Provide a raw Sarj calls:read API key in the sarj_ai resource.",
    );
  }
  if (
    !["listCalls", "getCall", "getCallTranscript", "getCallAnalysis"].includes(
      operation,
    )
  ) {
    throw new ReadError("Choose a supported Sarj read operation.");
  }
  if (!Number.isInteger(limit) || limit < 1 || limit > 100)
    throw new ReadError("limit must be an integer from 1 to 100.");
  if (status !== undefined && !STATUSES.includes(status))
    throw new ReadError("Choose a valid call status.");
  if (scenario_id !== undefined && !UUID.test(scenario_id))
    throw new ReadError("scenario_id must be a UUID.");
  if (
    cursor !== undefined &&
    (typeof cursor !== "string" || cursor.length > 128)
  )
    throw new ReadError("cursor must be at most 128 characters.");
  for (const value of [created_from, created_to]) {
    if (
      value !== undefined &&
      (typeof value !== "string" ||
        !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?(?:Z|[+-]\d\d:\d\d)$/.test(
          value,
        ) ||
        !Number.isFinite(Date.parse(value)))
    ) {
      throw new ReadError("Use ISO 8601 timestamps with a timezone.");
    }
  }
  if (
    created_from &&
    created_to &&
    Date.parse(created_from) >= Date.parse(created_to)
  )
    throw new ReadError("created_from must be earlier than created_to.");
  let path = "/calls";
  if (operation !== "listCalls") {
    if (typeof call_id !== "string" || !UUID.test(call_id))
      throw new ReadError("Provide the call UUID returned by listCalls.");
    path += "/" + encodeURIComponent(call_id);
    if (operation === "getCallTranscript") path += "/transcript";
    if (operation === "getCallAnalysis") path += "/analysis";
  }
  const url = new URL(BASE + path);
  if (operation === "listCalls") {
    for (const [key, value] of Object.entries({
      limit,
      status,
      scenario_id,
      created_from,
      created_to,
      cursor,
    })) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  try {
    const response = await fetch(url, {
      method: "GET",
      headers: {
        Authorization: "Bearer " + auth.api_key,
        Accept: "application/json",
      },
      redirect: "error",
      cache: "no-store",
      signal: controller.signal,
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      if (response.status === 401)
        throw new ReadError(
          "Sarj rejected the credential. Check or replace the API key.",
        );
      if (response.status === 403)
        throw new ReadError(
          "Sarj denied this read. Check calls:read, organization permissions and pilot eligibility.",
        );
      if (response.status === 404)
        throw new ReadError(
          "This call is unavailable to the connected account.",
        );
      if (response.status === 429)
        throw new ReadError("Sarj rate limit reached. Try again later.");
      throw new ReadError(
        "Sarj could not complete this read. Check the inputs and try again.",
      );
    }
    if (!response.body) throw new ReadError("Sarj returned an empty response.");
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let size = 0;
    let text = "";
    try {
      while (true) {
        const part = await reader.read();
        if (part.done) break;
        size += part.value.byteLength;
        if (size > 2 * 1024 * 1024)
          throw new ReadError(
            "The response is too large. Narrow the query or use Sarj directly.",
          );
        text += decoder.decode(part.value, { stream: true });
      }
      text += decoder.decode();
    } finally {
      await reader.cancel().catch(() => undefined);
      reader.releaseLock();
    }
    const payload: unknown = JSON.parse(text);
    if (
      !payload ||
      typeof payload !== "object" ||
      !Object.hasOwn(payload, "data")
    )
      throw new ReadError("Sarj returned an unexpected response.");
    return (payload as { data: unknown }).data;
  } catch (error) {
    if (error instanceof ReadError) throw error;
    if (controller.signal.aborted)
      throw new ReadError("Sarj read exceeded its 30-second deadline.");
    throw new ReadError("Sarj read failed. Check connectivity and try again.");
  } finally {
    clearTimeout(timer);
  }
}
