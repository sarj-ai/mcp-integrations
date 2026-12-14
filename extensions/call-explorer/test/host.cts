import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";

import * as vscode from "vscode";
import { z } from "zod";

export async function run() {
  const extension = vscode.extensions.getExtension<unknown>(
    "sarj-ai.sarj-call-explorer",
  );
  assert.ok(extension, "packaged extension is discoverable");
  await extension.activate();
  assert.equal(
    extension.exports,
    undefined,
    "activation exposes no session or SecretStorage access",
  );
  const commands = await vscode.commands.getCommands(true);
  const manifest = z
    .object({
      contributes: z.object({
        commands: z.array(z.object({ command: z.string() })),
      }),
    })
    .parse(extension.packageJSON);
  for (const command of manifest.contributes.commands)
    assert.ok(commands.includes(command.command), command.command);
  const originalFetch = fetch;
  const editorApi: typeof vscode = createRequire(
    path.join(extension.extensionPath, "dist/extension.js"),
  )("vscode");
  const originalInput = editorApi.window.showInputBox;
  const originalPick = editorApi.window.showQuickPick;
  let environment = "production";
  const reads: string[] = [];
  const id = "00000000-0000-4000-8000-000000000001";
  const call = {
    id,
    status: "completed",
    "created_at": "2026-12-08T10:00:00Z",
    duration: 42,
    outcome: null,
  };
  globalThis.fetch = async (url, options) => {
    if (
      ![
        "https://platform-api.sarj.ai/api/v1/calls",
        "https://voice-api-dev.sarj.ai/api/v1/calls",
      ].some((base) => requestUrl(url).startsWith(base))
    )
      return originalFetch(url, options);
    reads.push(requestUrl(url));
    assert.equal(
      new Headers(options?.headers).get("Authorization"),
      "Bearer SYNTHETIC_HOST_TEST",
    );
    return Response.json({
      data: requestUrl(url).includes("?")
        ? { calls: [call], "next_cursor": null }
        : requestUrl(url).endsWith("/transcript")
          ? { "call_id": id, turns: [] }
          : requestUrl(url).endsWith("/analysis")
            ? {
                "call_id": id,
                outcome: null,
                "agent_outcome": null,
                "caller_experience": null,
                "collected_data": null,
                flags: [],
              }
            : { id, status: "completed", report: null },
    });
  };
  try {
    Object.defineProperty(editorApi.window, "showQuickPick", {
      configurable: true,
      value: async (choices: { environment?: string }[]) =>
        choices.find((choice) => choice.environment === environment),
    });
    Object.defineProperty(editorApi.window, "showInputBox", {
      configurable: true,
      value: async (options: vscode.InputBoxOptions) => {
        assert.equal(options.password, true);
        return "SYNTHETIC_HOST_TEST";
      },
    });
    await vscode.commands.executeCommand("sarj.calls.connect");
    await vscode.commands.executeCommand("sarj.calls.refresh");
    assert.ok(
      reads.some((url) => url.includes("?")),
      "native Connect and Browse commands read the call list",
    );
    for (const command of ["inspect", "transcript", "analysis"]) {
      await vscode.commands.executeCommand(`sarj.calls.${command}`, { call });
      const document = vscode.window.activeTextEditor?.document;
      assert.ok(document);
      assert.equal(document.uri.scheme, "sarj-call");
      assert.ok(document.getText().includes(id));
      assert.equal(document.isUntitled, false);
    }
    const closing = vscode.window.activeTextEditor?.document;
    assert.ok(closing);
    const closed = new Promise<void>((resolve) => {
      const listener = vscode.window.tabGroups.onDidChangeTabs((event) => {
        if (
          event.closed.some(
            (tab) =>
              tab.input instanceof vscode.TabInputText &&
              tab.input.uri.toString() === closing.uri.toString(),
          )
        ) {
          listener.dispose();
          resolve();
        }
      });
    });
    const closedContentCleared = new Promise<void>((resolve) => {
      const listener = vscode.workspace.onDidChangeTextDocument((event) => {
        if (
          event.document === closing &&
          event.document.getText().includes("data cleared")
        ) {
          listener.dispose();
          resolve();
        }
      });
    });
    const tab = vscode.window.tabGroups.activeTabGroup.activeTab;
    assert.ok(tab);
    assert.ok(
      tab.input instanceof vscode.TabInputText &&
        tab.input.uri.toString() === closing.uri.toString(),
    );
    assert.equal(await vscode.window.tabGroups.close(tab), true);
    await Promise.race([
      Promise.all([closed, closedContentCleared]),
      new Promise<never>((_resolve, reject) => {
        setTimeout(
          () => reject(new Error("Closed tab content did not clear")),
          3000,
        );
      }),
    ]);
    const closedDocument = await vscode.workspace.openTextDocument(closing.uri);
    assert.ok(closedDocument.getText().includes("data cleared"));
    await vscode.commands.executeCommand("sarj.calls.analysis", { call });
    const document = vscode.window.activeTextEditor?.document;
    assert.ok(document);
    const cleared = new Promise<void>((resolve) => {
      const listener = vscode.workspace.onDidChangeTextDocument((event) => {
        if (
          event.document === document &&
          event.document.getText().includes("data cleared")
        ) {
          listener.dispose();
          resolve();
        }
      });
    });
    await vscode.commands.executeCommand("sarj.calls.disconnect");
    await Promise.race([
      cleared,
      new Promise<never>((_resolve, reject) => {
        setTimeout(
          () => reject(new Error("Virtual document did not clear")),
          3000,
        );
      }),
    ]);
    const count = reads.length;
    await vscode.commands.executeCommand("sarj.calls.refresh");
    assert.equal(
      reads.length,
      count,
      "Disconnect removes the stored credential before another read",
    );
    environment = "dev";
    await vscode.commands.executeCommand("sarj.calls.connect");
    await vscode.commands.executeCommand("sarj.calls.refresh");
    assert.ok(reads.slice(count).length >= 2);
    assert.ok(
      reads
        .slice(count)
        .every(
          (url) => new URL(url).origin === "https://voice-api-dev.sarj.ai",
        ),
    );
    await vscode.commands.executeCommand("sarj.calls.disconnect");
    process.stdout.write(
      "Extension host: native environment selection, no exported session; Connect/Browse, details/transcript/analysis, closed-tab/history cleanup and disconnect verified with synthetic transport.",
    );
  } finally {
    globalThis.fetch = originalFetch;
    Object.defineProperty(editorApi.window, "showInputBox", {
      configurable: true,
      value: originalInput,
    });
    Object.defineProperty(editorApi.window, "showQuickPick", {
      configurable: true,
      value: originalPick,
    });
    await vscode.commands.executeCommand("sarj.calls.disconnect");
  }
}

function requestUrl(input: Parameters<typeof fetch>[0]): string {
  return input instanceof Request ? input.url : input.toString();
}
