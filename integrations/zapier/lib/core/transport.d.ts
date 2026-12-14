// Generated from packages/connector-core; run make build.
export interface Request {
    url: string;
    method: "GET" | "POST";
    headers: Record<string, string>;
    body?: string;
    signal: AbortSignal;
    redirect: "manual";
}
export type Transport = (request: Request) => Promise<{
    status: number;
    body: unknown;
    retryAfter?: string | null;
}>;
