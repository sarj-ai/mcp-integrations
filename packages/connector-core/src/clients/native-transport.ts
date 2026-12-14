import type { Transport } from "../transport";
export const nativeTransport: Transport = async (request) => {
  const response = await fetch(request.url, request);
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  return {
    status: response.status,
    body,
    retryAfter: response.headers.get("retry-after"),
  };
};
