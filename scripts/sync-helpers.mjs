// Skill directories are installable on their own. Vendor the small CLI helper
// next to each checker and verify the copies in the normal test suite.
import { copyFileSync } from "node:fs";

const skills = new URL("../.agents/skills/", import.meta.url);
for (const name of ["docs-drift", "oss-ready"]) {
  copyFileSync(new URL("_shared/i18n.mjs", skills), new URL(name + "/scripts/i18n.mjs", skills));
}
