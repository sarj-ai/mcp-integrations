import * as vscode from "vscode";

import {
  callLink,
  ENVIRONMENTS,
  ReadError,
  ReadClient,
  STATUSES,
  type Call,
  type Filters,
  type Read,
  validateFilters,
} from "./api";
import { Session, type CallSession } from "./session";

class CallItem extends vscode.TreeItem {
  readonly call: Call;
  constructor(call: Call) {
    super(
      `${call.status ?? "unknown"} · ${new Date(call["created_at"]).toLocaleString()}`,
    );
    this.call = call;
    this.id = call.id;
    this.description =
      call.duration === null
        ? "Duration unavailable"
        : `${String(call.duration)}s`;
    this.tooltip = `${call.id}\nOutcome: ${call.outcome ?? "unavailable"}`;
    this.contextValue = "sarjCall";
    this.iconPath = new vscode.ThemeIcon("call-incoming");
    this.command = {
      command: "sarj.calls.inspect",
      title: "Inspect Call",
      arguments: [this],
    };
  }
}

// eslint-disable-next-line @sarj/sole-export-matches-filename -- VS Code loads the activate entrypoint named in package.json.
export function activate(context: vscode.ExtensionContext) {
  const session: CallSession = new Session(
    context.secrets,
    (token, environment) => ReadClient.forEnvironment(token, environment),
  );
  const changed = new vscode.EventEmitter<void>();
  const documentsChanged = new vscode.EventEmitter<vscode.Uri>();
  const view = vscode.window.createTreeView("sarj.calls", {
    treeDataProvider: {
      onDidChangeTreeData: changed.event,
      getTreeItem: (item: CallItem) => item,
      getChildren: () => session.page.calls.map((call) => new CallItem(call)),
    },
    showCollapseAll: false,
  });
  const documentUris = new Set<string>();
  let documentSequence = 0;
  function clear() {
    session.clear();
    for (const value of documentUris)
      documentsChanged.fire(vscode.Uri.parse(value));
    documentUris.clear();
    view.message = "Connect or browse calls to begin.";
    changed.fire();
  }
  const provider = vscode.workspace.registerTextDocumentContentProvider(
    "sarj-call",
    {
      onDidChange: documentsChanged.event,
      provideTextDocumentContent: (uri) =>
        session.documents.get(uri.toString()) ??
        "Sarj data cleared. Reconnect and reopen the call to view it.",
    },
  );
  async function load(next = false) {
    const page = await progress(async (signal) => session.list(next, signal));
    view.message = `${ENVIRONMENTS[session.environment].label} · ${String(page.calls.length)} calls${page["next_cursor"] ? " · Next Page available" : " · Last page"}`;
    changed.fire();
  }
  async function choose(item?: CallItem): Promise<Call | undefined> {
    if (item) return item.call;
    if (session.page.calls.length === 0) await load();
    const choice = await vscode.window.showQuickPick(
      session.page.calls.map((call) => ({
        label: `${call.status ?? "unknown"} · ${new Date(call["created_at"]).toLocaleString()}`,
        description: call.id,
        call,
      })),
      { title: "Choose a Sarj call" },
    );
    return choice?.call;
  }
  async function show(kind: Read, item?: CallItem) {
    const call = await choose(item);
    if (!call) return;
    const revision = session.revision;
    const content = await progress(async (signal) =>
      session.read(call, kind, signal),
    );
    if (revision !== session.revision)
      throw new ReadError("Read cancelled.", true);
    const uri = vscode.Uri.from({
      scheme: "sarj-call",
      path: `/${call.id}/${kind}-${String(++documentSequence)}.json`,
    });
    session.documents.set(uri.toString(), content);
    documentUris.add(uri.toString());
    await vscode.window.showTextDocument(
      await vscode.workspace.openTextDocument(uri),
      { preview: true },
    );
  }
  async function filters() {
    const value = await vscode.window.showQuickPick(
      [
        { label: "All statuses", value: undefined },
        ...STATUSES.map((status) => ({ label: status, value: status })),
      ],
      { title: "Filter Sarj calls by status" },
    );
    if (!value) return;
    const result: Filters = {};
    if (value.value !== undefined) result.status = value.value;
    for (const [field, label] of [
      ["scenario_id", "Scenario UUID (optional)"],
      ["created_from", "Created from — ISO 8601 with timezone (optional)"],
      ["created_to", "Created before — ISO 8601 with timezone (optional)"],
    ] as const) {
      // eslint-disable-next-line no-await-in-loop -- Optional filter dialogs collect dependent user input in order.
      const input = await vscode.window.showInputBox({
        title: label,
        value: session.filters[field] ?? "",
        ignoreFocusOut: true,
      });
      if (input === undefined) return;
      if (input.trim()) result[field] = input.trim();
    }
    validateFilters(result);
    session.filters = result;
    await load();
  }
  context.subscriptions.push(
    changed,
    documentsChanged,
    view,
    provider,
    vscode.window.tabGroups.onDidChangeTabs((event) => {
      for (const tab of event.closed) {
        if (
          !(tab.input instanceof vscode.TabInputText) ||
          tab.input.uri.scheme !== "sarj-call"
        )
          continue;
        const uri = tab.input.uri.toString();
        const stillOpen = vscode.window.tabGroups.all.some((group) =>
          group.tabs.some(
            (open) =>
              open.input instanceof vscode.TabInputText &&
              open.input.uri.toString() === uri,
          ),
        );
        if (!stillOpen) {
          session.documents.delete(uri);
          documentUris.delete(uri);
          documentsChanged.fire(tab.input.uri);
        }
      }
    }),
    { dispose: clear },
    context.secrets.onDidChange((event) => {
      if (event.key === "sarj.calls.apiKey") {
        const update = async () => {
          if (await session.secretChanged()) clear();
        };
        void update().catch(notify);
      }
    }),
    command("sarj.calls.connect", async () => {
      const choice = await vscode.window.showQuickPick(
        (["production", "dev", "preview"] as const).map((environment) => ({
          label: ENVIRONMENTS[environment].label,
          description: ENVIRONMENTS[environment].api,
          environment,
        })),
        { title: "Choose your Sarj environment", ignoreFocusOut: true },
      );
      if (!choice) return;
      const token = await vscode.window.showInputBox({
        title: `Connect to Sarj AI — ${choice.label}`,
        prompt:
          "Organization-scoped calls:read API key for this environment. Stored in VS Code SecretStorage.",
        password: true,
        ignoreFocusOut: true,
      });
      if (token === undefined) return;
      await progress(async (signal) =>
        session.connect(token.trim(), choice.environment, signal),
      );
      clear();
      await load();
    }),
    command("sarj.calls.disconnect", async () => {
      await session.disconnect();
      clear();
      void vscode.window.showInformationMessage(
        "Sarj AI disconnected. The stored API key and in-memory results were removed.",
      );
    }),
    command("sarj.calls.refresh", async () => load()),
    command("sarj.calls.nextPage", async () => {
      if (session.page["next_cursor"] === null) {
        void vscode.window.showInformationMessage(
          "No next page. Use Browse Calls to reload the first page.",
        );
        return;
      }
      await load(true);
    }),
    command("sarj.calls.filter", filters),
    command("sarj.calls.inspect", async (item) => show("detail", item)),
    command("sarj.calls.transcript", async (item) => show("transcript", item)),
    command("sarj.calls.analysis", async (item) => show("analysis", item)),
    command("sarj.calls.openInSarj", async (item) => {
      const call = await choose(item);
      if (call)
        await vscode.env.openExternal(
          vscode.Uri.parse(callLink(call.id, session.environment)),
        );
    }),
  );
}

const notify = (error: unknown) => {
  if (error instanceof ReadError && error.cancelled) return;
  void vscode.window.showErrorMessage(
    error instanceof ReadError
      ? error.message
      : "Sarj could not complete this action. Try again.",
  );
};
const progress = async <T>(action: (signal: AbortSignal) => Promise<T>) =>
  vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: "Reading Sarj calls",
      cancellable: true,
    },
    async (_progress, cancellation) => {
      const controller = new AbortController();
      const listener = cancellation.onCancellationRequested(() =>
        controller.abort(),
      );
      if (cancellation.isCancellationRequested) controller.abort();
      try {
        return await action(controller.signal);
      } finally {
        listener.dispose();
      }
    },
  );

function command(name: string, action: (item?: CallItem) => Promise<void>) {
  return vscode.commands.registerCommand(name, async (item?: CallItem) => {
    try {
      await action(item);
    } catch (error) {
      notify(error);
    }
  });
}
