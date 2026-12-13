import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createGateway, callbackReference } from '../assets/gateway.js';

test('requests use the Zendesk secure proxy and only the sidebar credential placeholder', async () => {
  let request;
  const gateway = createGateway({ request: async options => { request = options; return { status: 'queued' }; } }, 'tenant.example.com');
  await gateway.request('/sidebar/callbacks', 'POST', { ticket_id: 42, request_id: 'synthetic' });
  assert.equal(request.secure, true); assert.equal(request.cors, false);
  assert.equal(request.headers['X-Sarj-Sidebar-Key'], '{{setting.sidebar_key}}');
  assert.equal(request.url, 'https://tenant.example.com/sidebar/callbacks');
  assert.deepEqual(JSON.parse(request.data), { ticket_id: 42, request_id: 'synthetic' });
  assert.equal(request.headers.Authorization, undefined);
});
test('rejects URLs, userinfo, paths and routes outside the sidebar API', () => {
  for (const host of ['https://example.com', 'example.com/path', 'attacker@example.com', 'example.com:443', 'a..example.com']) assert.throws(() => createGateway({}, host));
  assert.throws(() => createGateway({}, 'example.com').request('/v1/tickets'));
});
test('a retry after a reload reuses its pending callback reference', () => {
  const data = new Map(), storage = { getItem: k => data.get(k), setItem: (k,v) => data.set(k,v) };
  assert.equal(callbackReference(storage, 'ticket-42', () => 'first-request'), 'first-request');
  assert.equal(callbackReference(storage, 'ticket-42', () => 'duplicate-request'), 'first-request');
});
test('English and Arabic translations contain the same UI keys and short copy fits Zendesk limits', async () => {
  const en = JSON.parse(await readFile(new URL('../translations/en.json', import.meta.url)));
  const ar = JSON.parse(await readFile(new URL('../translations/ar.json', import.meta.url)));
  assert.deepEqual(Object.keys(en.ui).sort(), Object.keys(ar.ui).sort());
  assert.ok(en.app.short_description.length <= 80); assert.ok(ar.app.short_description.length <= 80);
  assert.equal(en.app.name, ar.app.name);
});
