import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";

import { runTests } from "@vscode/test-electron";

const root = path.resolve(import.meta.dirname, "..");
const { positionals } = parseArgs({ allowPositionals: true, strict: true });
const [targetPath, testPath] = positionals;
const target = targetPath === undefined ? root : path.resolve(targetPath);

const profile = await mkdtemp(path.join(os.tmpdir(), "sarj-vsc-"));
try {
  await runTests({
    version: "1.149.1",
    extensionDevelopmentPath: target,
    extensionTestsPath:
      testPath !== undefined
        ? path.resolve(testPath)
        : path.join(root, "dist-test/test/host.cjs"),
    launchArgs: [
      `--user-data-dir=${profile}`,
      "--disable-extensions",
      "--skip-welcome",
      "--skip-release-notes",
    ],
  });
} finally {
  await rm(profile, { recursive: true, force: true });
}
