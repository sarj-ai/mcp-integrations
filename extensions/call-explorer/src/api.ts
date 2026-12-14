import { z } from "zod";
export const ENVIRONMENTS = {
  production: {
    label: "Production",
    api: "https://platform-api.sarj.ai/api/v1",
    app: "https://platform.sarj.ai",
  },
  dev: {
    label: "Dev",
    api: "https://voice-api-dev.sarj.ai/api/v1",
    app: "https://dev.platform.sarj.ai",
  },
  preview: {
    label: "Preview",
    api: "https://voice-api-preview.sarj.ai/api/v1",
    app: "https://preview.platform.sarj.ai",
  },
} as const;
export type Environment = keyof typeof ENVIRONMENTS;
const EnvironmentSchema = z.enum(["production", "dev", "preview"]);
export const isEnvironment = (value: unknown) =>
  EnvironmentSchema.safeParse(value).success;
export const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const STATUSES = [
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
] as const;
const MAX_BYTES = 2 * 1024 * 1024;

export interface Filters {
  status?: string;
  "scenario_id"?: string;
  "created_from"?: string;
  "created_to"?: string;
}
export type Call = z.output<typeof CallSchema>;
export type Page = z.output<typeof PageSchema>;
export type Read = "detail" | "transcript" | "analysis";

export class ReadError extends Error {
  readonly cancelled: boolean;
  constructor(message: string, cancelled = false) {
    super(message);
    this.name = "ReadError";
    this.cancelled = cancelled;
  }
}

const RecordSchema = z.record(z.string(), z.unknown());
const CallSchema = z.object({
  id: z.uuid(),
  "created_at": z.iso.datetime({ offset: true }),
  status: z.string().nullable(),
  duration: z.number().nonnegative().nullable(),
  outcome: z.string().nullable(),
});
const PageSchema = z.object({
  calls: z.array(CallSchema),
  "next_cursor": z.string().max(128).nullable(),
});
function record(value: unknown): Record<string, unknown> {
  const parsed = RecordSchema.safeParse(value);
  if (!parsed.success)
    throw new ReadError("Sarj returned an unexpected response.");
  return parsed.data;
}

export function validateFilters(filters: Filters): void {
  if (
    filters.status !== undefined &&
    !STATUSES.some((status) => status === filters.status)
  )
    throw new ReadError("Select a supported call status.");
  if (
    filters["scenario_id"] !== undefined &&
    !UUID.test(filters["scenario_id"])
  )
    throw new ReadError("Scenario ID must be a UUID.");
  for (const date of [filters["created_from"], filters["created_to"]]) {
    if (
      date !== undefined &&
      (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(
        date,
      ) ||
        !Number.isFinite(Date.parse(date)))
    )
      throw new ReadError("Use ISO 8601 timestamps with a timezone.");
  }
  if (
    filters["created_from"] &&
    filters["created_to"] &&
    Date.parse(filters["created_from"]) >= Date.parse(filters["created_to"])
  )
    throw new ReadError("Start time must be before end time.");
}

export function callLink(
  id: string,
  environment: Environment = "production",
): string {
  if (!UUID.test(id)) throw new ReadError("Choose a call from the list.");
  if (!isEnvironment(environment))
    throw new ReadError("Choose a supported Sarj environment.");
  return `${ENVIRONMENTS[environment].app}/calls?callId=${encodeURIComponent(id)}`;
}

export type JsonObject = Record<string, unknown>;
export interface CallReader {
  list: (
    filters: Filters,
    cursor: string | null,
    signal: AbortSignal,
  ) => Promise<Page>;
  read: (id: string, kind: Read, signal: AbortSignal) => Promise<JsonObject>;
}
export class ReadClient implements CallReader {
  static forEnvironment(token: string, environment: Environment): CallReader {
    return new ReadClient(
      token,
      async (...args) => fetch(...args),
      30_000,
      environment,
    );
  }
  readonly #token: string;
  readonly #fetcher: typeof fetch;
  readonly #timeoutMs: number;
  readonly #environment: Environment;
  constructor(
    token: string,
    fetcher: typeof fetch,
    timeoutMs: number,
    environment: Environment,
  ) {
    this.#token = token;
    this.#fetcher = fetcher;
    this.#timeoutMs = timeoutMs;
    this.#environment = environment;
    if (!/^[A-Za-z0-9\-._~+/]+=*$/.test(token) || token.length > 8192)
      throw new ReadError("Provide an organization-scoped calls:read API key.");
    if (!isEnvironment(environment))
      throw new ReadError("Choose a supported Sarj environment.");
  }

  async list(
    filters: Filters,
    cursor: string | null,
    signal: AbortSignal,
  ): Promise<Page> {
    validateFilters(filters);
    if (cursor !== null && cursor.length > 128)
      throw new ReadError("Sarj returned an invalid page cursor.");
    const query = new URLSearchParams({ limit: "20" });
    for (const [name, value] of Object.entries(filters))
      if (value !== undefined) query.set(name, String(value));
    if (cursor !== null) query.set("cursor", cursor);
    const data = await this.#request(`/calls?${query}`, signal);
    const page = PageSchema.safeParse(data);
    if (!page.success)
      throw new ReadError("Sarj returned an unexpected call record.");
    return page.data;
  }

  async read(id: string, kind: Read, signal: AbortSignal): Promise<JsonObject> {
    if (!UUID.test(id)) throw new ReadError("Choose a call from the list.");
    const suffix = kind === "detail" ? "" : `/${kind}`;
    const data = await this.#request(
      `/calls/${encodeURIComponent(id)}${suffix}`,
      signal,
    );
    if ((kind === "detail" ? data["id"] : data["call_id"]) !== id)
      throw new ReadError("Sarj returned data for a different call.");
    return data;
  }

  async #request(path: string, signal: AbortSignal): Promise<JsonObject> {
    const deadline = AbortSignal.timeout(this.#timeoutMs);
    try {
      const response = await this.#fetcher(
        `${ENVIRONMENTS[this.#environment].api}${path}`,
        {
          method: "GET",
          headers: {
            Authorization: `Bearer ${this.#token}`,
            Accept: "application/json",
          },
          redirect: "error",
          cache: "no-store",
          signal: AbortSignal.any([signal, deadline]),
        },
      );
      if (!response.ok) {
        await response.body?.cancel();
        const messages: Record<number, string | undefined> = {
          401: "Sarj rejected the API key. Reconnect with a valid key.",
          403: "Access denied. Check calls:read, organization permissions and read eligibility.",
          404: "This call is unavailable to the connected organization.",
          429: "Sarj rate limit reached. Try again later.",
        };
        const message = messages[response.status];
        throw new ReadError(
          message ?? "Sarj could not complete this read. Try again later.",
        );
      }
      if (!response.body)
        throw new ReadError("Sarj returned an empty response.");
      const chunks: Uint8Array[] = [];
      let size = 0;
      for await (const chunk of response.body) {
        size += chunk.byteLength;
        if (size > MAX_BYTES)
          throw new ReadError(
            "This result is too large. Narrow the query or open Sarj.",
          );
        chunks.push(chunk);
      }
      const bytes = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
      }
      return record(
        record(JSON.parse(new TextDecoder().decode(bytes)))["data"],
      );
    } catch (error) {
      if (signal.aborted) throw new ReadError("Read cancelled.", true);
      if (deadline.aborted)
        throw new ReadError("Sarj read exceeded its 30-second deadline.");
      if (error instanceof ReadError) throw error;
      throw new ReadError(
        "Sarj read failed. Check connectivity and try again.",
      );
    }
  }
}
