// Generated from packages/connector-core; run make build.
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.nativeTransport = void 0;
const nativeTransport = async (request) => {
    const response = await fetch(request.url, request);
    let body;
    try {
        body = await response.json();
    }
    catch {
        body = null;
    }
    return {
        status: response.status,
        body,
        retryAfter: response.headers.get("retry-after"),
    };
};
exports.nativeTransport = nativeTransport;
