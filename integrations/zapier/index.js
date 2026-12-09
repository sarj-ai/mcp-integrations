const platform = require('zapier-platform-core');
const { version } = require('./package.json');

const environments = {
  production: { api: 'https://platform-api.sarj.ai/api/v1', app: 'https://platform.sarj.ai' },
  dev: { api: 'https://voice-api-dev.sarj.ai/api/v1', app: 'https://dev.platform.sarj.ai' },
  preview: { api: 'https://voice-api-preview.sarj.ai/api/v1', app: 'https://preview.platform.sarj.ai' },
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const exampleId = '00000000-0000-4000-8000-000000000001';

function environment(z, bundle) {
  const name = bundle.authData.environment;
  if (!Object.hasOwn(environments, name)) throw new z.errors.Error('Reconnect and select a supported Sarj environment.', 'InvalidEnvironment');
  return environments[name];
}

async function request(z, bundle, path, params, allowMissing = false) {
  const token = bundle.authData.apiKey;
  if (typeof token !== 'string' || !/^[A-Za-z0-9\-._~+/]+=*$/.test(token) || token.length > 8192) throw new z.errors.Error('Enter an organization-scoped calls:read API key.', 'InvalidKey');
  const response = await z.request({
    url: `${environment(z, bundle).api}${path}`,
    method: 'GET',
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    params,
    redirect: 'manual',
    skipThrowForStatus: true,
  });
  if (response.status === 404 && allowMissing) return null;
  if (response.status === 401) throw new z.errors.ExpiredAuthError('Sarj rejected the API key. Reconnect with a valid key.');
  if (response.status === 403) throw new z.errors.Error('Access denied. Check calls:read and organization permissions.', 'AccessDenied', 403);
  if (response.status === 429) throw new z.errors.ThrottledError('Sarj rate limit reached. Try again later.', 60);
  if (response.status < 200 || response.status >= 300) throw new z.errors.Error('Sarj could not complete this read. Try again later.', 'ReadFailed', response.status);
  let data;
  try { data = response.json.data; } catch { /* Return a safe error instead of a response body. */ }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new z.errors.Error('Sarj returned an unexpected response.', 'InvalidResponse');
  return data;
}

function summary(z, bundle, call) {
  if (!call || typeof call.id !== 'string' || !uuid.test(call.id) || typeof call.created_at !== 'string' || !Number.isFinite(Date.parse(call.created_at))) throw new z.errors.Error('Sarj returned an unexpected call record.', 'InvalidResponse');
  return {
    id: call.id,
    created_at: call.created_at,
    status: call.status ?? null,
    duration: call.duration ?? null,
    outcome: call.outcome ?? null,
    call_url: `${environment(z, bundle).app}/calls?callId=${encodeURIComponent(call.id)}`,
  };
}

async function listCalls(z, bundle) {
  const data = await request(z, bundle, '/calls', { limit: 100 });
  if (!Array.isArray(data.calls)) throw new z.errors.Error('Sarj returned an unexpected call list.', 'InvalidResponse');
  return data.calls.map(call => summary(z, bundle, call)).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
}

function search(key, label, noun, suffix) {
  return {
    key,
    noun,
    display: { label, description: `Finds the available ${noun.toLowerCase()} for an authorized Sarj call ID.` },
    operation: {
      inputFields: [{ key: 'call_id', label: 'Call ID', type: 'string', required: true, dynamic: 'new_call.id.id', helpText: 'Select a recent call or enter a call UUID from Sarj or the New Call trigger.' }],
      perform: async (z, bundle) => {
        const id = bundle.inputData.call_id;
        if (typeof id !== 'string' || !uuid.test(id)) throw new z.errors.Error('Call ID must be a UUID.', 'InvalidCallId');
        const data = await request(z, bundle, `/calls/${id}${suffix}`, undefined, true);
        if (data === null) return [];
        if ((suffix ? data.call_id : data.id) !== id) throw new z.errors.Error('Sarj returned data for a different call.', 'InvalidResponse');
        return [{ ...data, id }];
      },
      sample: suffix ? { id: exampleId, call_id: exampleId } : { id: exampleId, status: 'completed' },
      outputFields: [{ key: 'id', label: 'Call ID', type: 'string' }],
    },
  };
}

module.exports = {
  version,
  platformVersion: platform.version,
  flags: { cleanInputData: false },
  authentication: {
    type: 'custom',
    fields: [
      { key: 'environment', label: 'Environment', type: 'string', required: true, choices: { production: 'Production', dev: 'Dev', preview: 'Preview' }, helpText: 'Select the environment that issued your API key: [Production](https://platform.sarj.ai/api-keys), [Dev](https://dev.platform.sarj.ai/api-keys), or [Preview](https://preview.platform.sarj.ai/api-keys).' },
      { key: 'apiKey', label: 'API Key', type: 'password', required: true, helpText: 'Create an organization-scoped key with only calls:read in your environment’s [API Keys page](https://platform.sarj.ai/api-keys). Zapier receives the call data you explicitly read.' },
    ],
    test: async (z, bundle) => {
      const data = await request(z, bundle, '/calls', { limit: 1 });
      if (!Array.isArray(data.calls)) throw new z.errors.Error('Sarj returned an unexpected call list.', 'InvalidResponse');
      return { environment: bundle.authData.environment };
    },
    connectionLabel: '{{environment}} · Sarj call reads',
  },
  triggers: {
    new_call: {
      key: 'new_call',
      noun: 'Call',
      display: { label: 'New Call', description: 'Triggers when a new call record is created. The call may still be queued or processing.' },
      operation: {
        perform: listCalls,
        sample: { id: exampleId, created_at: '2026-12-09T10:00:00Z', status: 'queued', duration: null, outcome: null, call_url: `https://platform.sarj.ai/calls?callId=${exampleId}` },
        outputFields: [
          { key: 'id', label: 'Call ID', type: 'string' },
          { key: 'created_at', label: 'Created At', type: 'datetime' },
          { key: 'status', label: 'Status', type: 'string' },
          { key: 'duration', label: 'Duration', type: 'number' },
          { key: 'outcome', label: 'Outcome', type: 'string' },
          { key: 'call_url', label: 'Call URL', type: 'string' },
        ],
      },
    },
  },
  searches: {
    call: search('call', 'Find Call', 'Call', ''),
    transcript: search('transcript', 'Find Call Transcript', 'Transcript', '/transcript'),
    analysis: search('analysis', 'Find Call Analysis', 'Analysis', '/analysis'),
  },
};
