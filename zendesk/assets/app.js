import { createGateway, callbackReference } from "./gateway.js";
import { strings } from "./locales.js";
const client = window.ZAFClient.init();
let labels = strings.en, gateway, ticketId, host, active = 0, pending = false;
const el = id => document.getElementById(id);
const node = (name, text, className) => { const value = document.createElement(name); if (text !== undefined) value.textContent = text; if (className) value.className = className; return value; };
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
function translate(locale) {
  const language = /^ar(?:-|$)/i.test(locale) ? "ar" : "en"; labels = strings[language];
  document.documentElement.lang = language; document.documentElement.dir = language === "ar" ? "rtl" : "ltr";
  for (const [id, key] of [["title","title"],["refresh","refresh"],["callback","callback"],["callback-hint","callbackHint"],["history-hint","historyHint"]]) el(id).textContent = labels[key];
}
function section(label, text) { const details = node("details"); details.append(node("summary", label), node("pre", text || "—")); return details; }
function render(calls) {
  const container = el("calls"); container.replaceChildren();
  for (const call of calls) {
    const article = node("article"); article.append(node("h2", call.outcome || call.status), node("p", [call.language, call.dialect, new Date(call.occurred_at).toLocaleString(document.documentElement.lang)].filter(Boolean).join(" · "), "meta"));
    article.append(section(labels.summary, call.summary), section(labels.transcript, call.transcript));
    if (call.recording_url) {
      const button = node("button", labels.recording, "recording"); button.type = "button";
      button.addEventListener("click", async () => { button.disabled = true; try {
        const result = await gateway.request(`/sidebar/calls/${encodeURIComponent(call.id)}/recording`);
        const url = new URL(result.url); if (url.protocol !== "https:") throw new Error("Invalid recording URL");
        const link = node("a", labels.download, "recording-link"); link.href = url.href; link.target = "_blank"; link.rel = "noopener noreferrer"; button.replaceWith(link);
      } catch { button.textContent = labels.recordingError; } }); article.append(button);
    }
    container.append(article);
  }
}
const pendingKey = () => `sarj.callback.${host}.${ticketId}`;
async function watchCallback(reference, generation, key, api) {
  if (generation !== active) return;
  pending = true; el("callback").disabled = true; el("callback-status").textContent = labels.queued;
  for (let attempt = 0; attempt < 12 && generation === active; attempt++) {
    const result = await api.request(`/sidebar/callbacks/${encodeURIComponent(reference)}`);
    if (generation !== active) return;
    if (result.status === "completed") { sessionStorage.removeItem(key); pending = false; el("callback-status").textContent = `${labels.completed} ${result.call_id}`; el("callback").disabled = false; return; }
    if (["failed", "needs_reconciliation"].includes(result.status)) { pending = result.status === "needs_reconciliation"; if (!pending) sessionStorage.removeItem(key); el("callback-status").textContent = pending ? labels.unknown : labels.failed; el("callback").disabled = pending; return; }
    await pause(2500);
  }
  if (generation === active) el("callback-status").textContent = labels.pending;
}
async function refresh() {
  const generation = ++active; pending = false; el("callback-status").textContent = ""; el("status").textContent = labels.loading; el("callback").disabled = true; el("calls").replaceChildren();
  try {
    const context = await client.get(["ticket.id", "currentUser.locale"]); if (generation !== active) return; translate(context["currentUser.locale"] || navigator.language);
    ticketId = Number(context["ticket.id"]); if (!Number.isSafeInteger(ticketId) || ticketId < 1) { el("status").textContent = labels.saveTicket; return; }
    const metadata = await client.metadata(); if (generation !== active) return; host = metadata.settings.gateway_host; gateway = createGateway(client, host);
    const result = await gateway.request(`/sidebar/tickets/${ticketId}/calls`); if (generation !== active) return;
    render(result.calls); el("status").textContent = result.missing_phone ? labels.missingPhone : result.calls.length ? "" : labels.empty;
    pending = !!sessionStorage.getItem(pendingKey()); el("callback").disabled = result.missing_phone || pending;
    if (pending) await watchCallback(sessionStorage.getItem(pendingKey()), generation, pendingKey(), gateway);
  } catch { if (generation === active) el("status").textContent = labels.connectionError; }
  finally { void client.invoke("resize", { width: "100%", height: "650px" }); }
}
el("callback").addEventListener("click", async () => {
  if (pending || !gateway || !ticketId) return; pending = true; el("callback").disabled = true;
  const generation = active, key = pendingKey(), api = gateway, selectedTicket = ticketId;
  const reference = callbackReference(sessionStorage, key, () => crypto.randomUUID());
  try { await api.request("/sidebar/callbacks", "POST", { ticket_id: selectedTicket, request_id: reference }); await watchCallback(reference, generation, key, api); }
  catch { if (generation === active) el("callback-status").textContent = labels.callbackError; }
});
el("refresh").addEventListener("click", refresh);
client.on("app.activated", refresh); client.on("ticket.requester.id.changed", refresh);
void refresh();
