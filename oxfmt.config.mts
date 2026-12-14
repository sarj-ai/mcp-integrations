import { createConfig } from "./oxfmt.strict.mts";

// Shared Standards style; repository-owned file coverage and exclusions.
export default createConfig({
  "ignorePatterns": [
    "packages/ai-sdk-tools/node_modules/",
    "packages/ai-sdk-tools/dist/",
    "packages/ai-sdk-tools/package-lock.json",
    "packages/ai-sdk-tools/*.tgz",
  ],
});
