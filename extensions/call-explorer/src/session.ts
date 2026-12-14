import { hash, timingSafeEqual } from "node:crypto";

import { z } from "zod";

import {
  type CallReader,
  ReadError,
  type Call,
  type Environment,
  type Filters,
  type Page,
  type Read,
} from "./api";

export const SECRET_KEY = "sarj.calls.apiKey";
export interface Secrets {
  get: (key: string) => PromiseLike<string | undefined>;
  store: (key: string, value: string) => PromiseLike<void>;
  delete: (key: string) => PromiseLike<void>;
}

const StoredConnectionSchema = z.object({
  token: z.string(),
  environment: z.enum(["production", "dev", "preview"]),
});
function connection(stored: string): {
  token: string;
  environment: Environment;
} {
  if (!stored.startsWith("{"))
    return { token: stored, environment: "production" };
  let raw: unknown;
  try {
    raw = JSON.parse(stored);
  } catch {
    throw new ReadError("Reconnect to Sarj AI and choose an environment.");
  }
  const parsed = StoredConnectionSchema.safeParse(raw);
  if (!parsed.success)
    throw new ReadError("Reconnect to Sarj AI and choose an environment.");
  return parsed.data;
}

export interface CallSession {
  page: Page;
  filters: Filters;
  readonly documents: Map<string, string>;
  readonly revision: number;
  readonly environment: Environment;
  connect: (
    token: string,
    environment?: Environment,
    cancellation?: AbortSignal,
  ) => Promise<void>;
  disconnect: () => Promise<void>;
  secretChanged: () => Promise<boolean>;
  clear: () => void;
  list: (next?: boolean, cancellation?: AbortSignal) => Promise<Page>;
  read: (call: Call, kind: Read, cancellation?: AbortSignal) => Promise<string>;
}
export class Session implements CallSession {
  page: Page = { calls: [], "next_cursor": null };
  filters: Filters = {};
  readonly documents = new Map<string, string>();
  #generation = 0;
  #listRequest = 0;
  #authRequest = 0;
  #credentialRevision = 0;
  #currentCredential: string | undefined | null = null;
  #secretMutation: Promise<unknown> = Promise.resolve();
  readonly #pending = new Set<AbortController>();
  #activeEnvironment: Environment = "production";
  readonly #secrets: Secrets;
  readonly #client: (token: string, environment: Environment) => CallReader;
  constructor(
    secrets: Secrets,
    client: (token: string, environment: Environment) => CallReader,
  ) {
    this.#secrets = secrets;
    this.#client = client;
  }

  get revision(): number {
    return this.#generation;
  }
  get environment(): Environment {
    return this.#activeEnvironment;
  }

  async connect(
    token: string,
    environment: Environment = "production",
    cancellation?: AbortSignal,
  ): Promise<void> {
    const request = ++this.#authRequest;
    this.clear();
    await this.#mutateSecret(async () => {
      if (request !== this.#authRequest)
        throw new ReadError("Read cancelled.", true);
      this.#currentCredential = undefined;
      await this.#secrets.delete(SECRET_KEY);
    });
    if (request !== this.#authRequest)
      throw new ReadError("Read cancelled.", true);
    await this.#run(
      async (signal) => this.#client(token, environment).list({}, null, signal),
      cancellation,
    );
    if (request !== this.#authRequest)
      throw new ReadError("Read cancelled.", true);
    this.clear();
    await this.#mutateSecret(async () => {
      if (request !== this.#authRequest)
        throw new ReadError("Read cancelled.", true);
      const stored = JSON.stringify({ token, environment });
      this.#currentCredential = stored;
      await this.#secrets.store(SECRET_KEY, stored);
      if (request !== this.#authRequest)
        throw new ReadError("Read cancelled.", true);
      this.#activeEnvironment = environment;
    });
    this.filters = {};
  }

  async disconnect(): Promise<void> {
    ++this.#authRequest;
    this.clear();
    this.filters = {};
    await this.#mutateSecret(async () => {
      this.#currentCredential = undefined;
      await this.#secrets.delete(SECRET_KEY);
    });
  }

  async secretChanged(): Promise<boolean> {
    const read = ++this.#credentialRevision;
    await this.#secretMutation;
    const token = await this.#secrets.get(SECRET_KEY);
    if (
      read !== this.#credentialRevision ||
      (this.#currentCredential !== null &&
        timingSafeEqual(
          hash("sha256", token ?? "", "buffer"),
          hash("sha256", this.#currentCredential ?? "", "buffer"),
        ))
    )
      return false;
    this.#currentCredential = token;
    ++this.#authRequest;
    this.clear();
    return true;
  }

  async #mutateSecret(action: () => Promise<void>): Promise<void> {
    const previous = this.#secretMutation;
    const complete = Promise.withResolvers<null>();
    this.#secretMutation = complete.promise;
    await previous;
    try {
      await action();
    } finally {
      complete.resolve(null);
    }
  }

  clear(): void {
    this.#generation++;
    this.#listRequest++;
    for (const operation of this.#pending) operation.abort();
    this.#pending.clear();
    this.page = { calls: [], "next_cursor": null };
    this.documents.clear();
  }

  async list(next = false, cancellation?: AbortSignal): Promise<Page> {
    if (next && this.page["next_cursor"] === null) return this.page;
    const generation = this.#generation;
    const request = ++this.#listRequest;
    const cursor = next ? this.page["next_cursor"] : null;
    const page = await this.#withClient(
      async (client, signal) => client.list(this.filters, cursor, signal),
      cancellation,
    );
    if (generation !== this.#generation || request !== this.#listRequest)
      throw new ReadError("Read cancelled.", true);
    this.page = page;
    return page;
  }

  async read(
    call: Call,
    kind: Read,
    cancellation?: AbortSignal,
  ): Promise<string> {
    const result = await this.#withClient(
      async (client, signal) => client.read(call.id, kind, signal),
      cancellation,
    );
    let status: string | undefined;
    if (
      kind === "transcript" &&
      Array.isArray(result["turns"]) &&
      result["turns"].length === 0
    )
      status =
        "No transcript is available. It may be pending or unavailable for this call.";
    if (
      kind === "analysis" &&
      result["outcome"] === null &&
      result["agent_outcome"] === null &&
      result["caller_experience"] === null &&
      result["collected_data"] === null &&
      Array.isArray(result["flags"]) &&
      result["flags"].length === 0
    )
      status =
        "No analysis is available. Processing may be pending, skipped or unsuccessful.";
    return JSON.stringify(
      { ...(!!status && { availability: status }), ...result },
      null,
      2,
    );
  }

  async #withClient<T>(
    operation: (client: CallReader, signal: AbortSignal) => Promise<T>,
    cancellation?: AbortSignal,
  ): Promise<T> {
    return this.#run(async (signal) => {
      const stored = await this.#secrets.get(SECRET_KEY);
      if (!stored) throw new ReadError("Connect to Sarj AI first.");
      if (this.#currentCredential === null) this.#currentCredential = stored;
      if (signal.aborted) throw new ReadError("Read cancelled.", true);
      const { token, environment } = connection(stored);
      this.#activeEnvironment = environment;
      return operation(this.#client(token, environment), signal);
    }, cancellation);
  }

  async #run<T>(
    operation: (signal: AbortSignal) => Promise<T>,
    cancellation?: AbortSignal,
  ): Promise<T> {
    const generation = this.#generation;
    const controller = new AbortController();
    this.#pending.add(controller);
    try {
      const signal = cancellation
        ? AbortSignal.any([controller.signal, cancellation])
        : controller.signal;
      const result = await operation(signal);
      if (generation !== this.#generation || signal.aborted)
        throw new ReadError("Read cancelled.", true);
      return result;
    } finally {
      this.#pending.delete(controller);
    }
  }
}
