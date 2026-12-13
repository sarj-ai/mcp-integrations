# Sarj AI Zendesk sidebar

Private ZAF v2 Support ticket-sidebar app for the Zendesk gateway in `sarj-ai/connector-gateway/apps/zendesk`. English and Arabic UI with RTL support. No Sarj API key or Zendesk OAuth token is shipped to the iframe.

```sh
cd zendesk
npm ci
npm test
npm run validate
npm run server
```

Open a saved synthetic ticket in your test instance with `?zcli_apps=4577`. The local configuration contains only a placeholder. ZCLI does **not** render secure settings: use a private installation for a full gateway test; never make a real key a nonsecure parameter to work around that limitation. See [ZCLI limitations](https://developer.zendesk.com/documentation/apps/getting-started/using-zcli/).

The installer supplies `gateway_host` (hostname only, HTTPS) and `sidebar_key` (secure). The iframe passes the key placeholder through the Zendesk request proxy with `secure: true`; browser JavaScript never reads its value. Each tenant uses its own Worker and key. Restrict app installation/access to the agents authorized to view Sarj call data. The gateway service account's ticket access is not reduced to the viewing agent's own Zendesk role.

The app reads the saved ticket's requester through the gateway, shows up to 20 calls received during the connection's last 30 days, and fetches recordings only on an explicit click. It queues a callback using the ticket ID, with the phone and scenario resolved server-side. A pending request reference survives iframe refreshes. An uncertain result stays blocked until an administrator reconciles it in Sarj.

Brand source: `../assets/icon.png` (existing Sarj brand icon); derived PNGs are 320×320 and 128×128. No Zendesk trademark is included in the app icon. UI locale source is `translations/{en,ar}.json`; `npm run build` generates the bundled labels.

`private: true` is intentional during Phase A. Do not submit a Marketplace review ZIP or change public availability before the end-to-end test and Nasr's explicit submission approval. A private test-install archive is not a Marketplace submission.

Full tenant setup, native callback trigger configuration, connector registration and data handling: [setup guide](docs/setup.md).
