import {
  InsufficientScopeError,
  ProtocolError,
  SdkError,
  SdkErrorCode,
  SdkHttpError,
  UnauthorizedError,
} from '@modelcontextprotocol/client';
import type { SarjReadToolName } from './schemas.js';

export type SarjToolsErrorCode =
  | 'CONFIGURATION'
  | 'AUTHENTICATION'
  | 'AUTHORIZATION'
  | 'INVALID_INPUT'
  | 'CONNECTION'
  | 'PROTOCOL'
  | 'TOOL_ERROR'
  | 'TIMEOUT'
  | 'ABORTED'
  | 'CLOSED';

const messages: Record<SarjToolsErrorCode, string> = {
  CONFIGURATION:
    'Invalid Sarj tools configuration. Check the credential, endpoint, and timeout.',
  AUTHENTICATION:
    'Sarj authentication failed. Supply a valid API key or bearer access token.',
  AUTHORIZATION:
    'Sarj denied access. Check calls:read scope and organization permissions.',
  INVALID_INPUT: 'Invalid Sarj tool input. Check the tool input schema.',
  CONNECTION: 'The Sarj MCP connection failed.',
  PROTOCOL:
    'The Sarj MCP server returned an invalid or unsuccessful protocol response.',
  TOOL_ERROR:
    'The Sarj MCP tool reported an error. Check access and call availability.',
  TIMEOUT: 'The Sarj MCP request timed out.',
  ABORTED: 'The Sarj MCP request was cancelled.',
  CLOSED:
    'This Sarj tools instance is closed. Create a new instance to reconnect.',
};

/** Safe to inspect: no credential, raw response body, input, or upstream cause. */
export class SarjToolsError extends Error {
  readonly code: SarjToolsErrorCode;
  readonly toolName: SarjReadToolName | undefined;
  readonly status: number | undefined;
  readonly rpcCode: number | undefined;

  constructor(
    code: SarjToolsErrorCode,
    details: {
      toolName?: SarjReadToolName;
      status?: number;
      rpcCode?: number;
    } = {},
  ) {
    super(messages[code]);
    this.name = 'SarjToolsError';
    this.code = code;
    this.toolName = details.toolName;
    this.status = details.status;
    this.rpcCode = details.rpcCode;
  }
}

export function normalizeError(
  error: unknown,
  toolName?: SarjReadToolName,
): SarjToolsError {
  if (error instanceof SarjToolsError) return error;
  const details = toolName === undefined ? {} : { toolName };
  if (error instanceof UnauthorizedError) {
    return new SarjToolsError('AUTHENTICATION', { ...details, status: 401 });
  }
  if (error instanceof InsufficientScopeError) {
    return new SarjToolsError('AUTHORIZATION', { ...details, status: 403 });
  }
  if (error instanceof SdkHttpError) {
    return new SarjToolsError(
      error.status === 401
        ? 'AUTHENTICATION'
        : error.status === 403
          ? 'AUTHORIZATION'
          : 'CONNECTION',
      { ...details, status: error.status },
    );
  }
  if (error instanceof ProtocolError) {
    return new SarjToolsError('PROTOCOL', { ...details, rpcCode: error.code });
  }
  if (error instanceof SdkError) {
    if (error.code === SdkErrorCode.RequestTimeout)
      return new SarjToolsError('TIMEOUT', details);
    if (error.code === SdkErrorCode.InvalidResult)
      return new SarjToolsError('PROTOCOL', details);
  }
  if (error instanceof Error && error.name === 'TimeoutError') {
    return new SarjToolsError('TIMEOUT', details);
  }
  if (error instanceof Error && error.name === 'AbortError') {
    return new SarjToolsError('ABORTED', details);
  }
  return new SarjToolsError('CONNECTION', details);
}
