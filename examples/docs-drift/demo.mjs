import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const checker = fileURLToPath(new URL("../../.agents/skills/docs-drift/scripts/docs-drift.mjs", import.meta.url));
const fixture = fileURLToPath(new URL("./", import.meta.url));

// Run the checker on both documents. Neither package's scripts are invoked.
for (const [file, expected] of [["README.md", 1], ["fixed.md", 0]]) {
  const result = spawnSync(process.execPath, [checker, fixture, "--file", file, "--require-checks"], {
    stdio: "inherit",
  });
  if (result.error) throw result.error;
  if (result.status !== expected) {
    throw new Error(`${file} returned ${result.status}, expected ${expected}`);
  }
}
