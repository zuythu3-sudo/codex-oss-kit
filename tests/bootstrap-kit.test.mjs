import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "..");
const script = path.join(repoRoot, ".agents/skills/bootstrap-kit/scripts/bootstrap-kit.mjs");

function run(target, extra = []) {
  return spawnSync(process.execPath, [script, target, ...extra], { encoding: "utf8" });
}

test("both guides, the installer and the sample Action use the revision exercised by CI", () => {
  const read = file => fs.readFileSync(path.join(repoRoot, file), "utf8");
  const ci = read(".github/workflows/ci.yml");
  const name = "zuythu3-sudo/codex-oss-kit";
  const pin = ci.match(/KIT: github:zuythu3-sudo\/codex-oss-kit#([a-f0-9]{40})\s/)?.[1];
  assert.ok(pin, "Pin the published quickstart to a full commit SHA");
  for (const file of ["README.md", "README.zh-CN.md", "examples/maintainer-check.yml", ".github/workflows/ci.yml"]) {
    const text = read(file);
    assert.ok(text.includes("uses: " + name + "@" + pin), file + " Action revision");
    if (!file.endsWith(".md")) continue;
    const commands = text.split(/\r?\n/).filter(line => line.startsWith("npx --yes "));
    const spec = "github:" + name + "#" + pin;
    assert.ok(commands.some(line => line.startsWith("npx --yes --package=" + spec + " docs-drift . --require-checks --guides")), file);
    const installs = commands.filter(line => line.startsWith("npx --yes " + spec + " ."));
    assert.ok(installs.some(line => line.includes("--dry-run")), file + " preview");
    assert.ok(installs.some(line => !line.includes("--dry-run")), file + " install");
  }
});

for (const name of ["docs-drift", "oss-ready"]) {
  test(`${name} works when a directory installs only that one skill`, (t) => {
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), "kit single skill-"));
    t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
    const folder = path.join(temp, "skills", name);
    fs.cpSync(path.join(repoRoot, ".agents", "skills", name), folder, { recursive: true });
    const installed = path.join(folder, "scripts", name + ".mjs");
    const result = spawnSync(process.execPath, [installed, repoRoot, "--json", "--lang", "zh"], {
      cwd: temp, encoding: "utf8",
    });
    assert.equal(result.status, 0, result.stderr || result.stdout);
    const report = JSON.parse(result.stdout);
    assert.equal(report.lang, "zh");
    assert.equal(report.ok, true);
    if (name === "docs-drift") assert.ok(report.summary.checked > 0);
    else assert.ok(report.checks.length > 0);
  });
}

test("standalone language helpers stay in sync with the kit", () => {
  const skills = path.join(repoRoot, ".agents", "skills");
  const read = (relative) => fs.readFileSync(path.join(skills, relative), "utf8").replaceAll("\r\n", "\n");
  for (const name of ["docs-drift", "oss-ready"]) {
    assert.equal(read(name + "/scripts/i18n.mjs"), read("_shared/i18n.mjs"), "Run node scripts/sync-helpers.mjs");
  }
});

test("an isolated installer explains how to get the full kit and writes nothing", (t) => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "kit-only-installer-"));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const dest = path.join(temp, "target");
  const folder = path.join(temp, "skills", "bootstrap-kit");
  fs.mkdirSync(dest);
  fs.cpSync(path.join(repoRoot, ".agents/skills/bootstrap-kit"), folder, { recursive: true });
  const result = spawnSync(process.execPath, [path.join(folder, "scripts/bootstrap-kit.mjs"), dest, "--json"], { encoding: "utf8" });
  assert.equal(result.status, 1);
  assert.match(JSON.parse(result.stdout).error, /full codex-oss-kit checkout/);
  assert.deepEqual(fs.readdirSync(dest), []);
});

test("dry-run does not write files", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "bootstrap-dry-"));
  const result = run(root, ["--dry-run", "--json"]);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  const report = JSON.parse(result.stdout);
  assert.equal(report.ok, true);
  assert.ok(report.skills.every((item) => item.action === "would-copy"));
  assert.equal(report.agents.action, "would-write");
  assert.equal(fs.existsSync(path.join(root, "AGENTS.md")), false);
  assert.equal(fs.existsSync(path.join(root, ".agents")), false);
});

test("bootstrap copies skills and writes AGENTS.md with detected npm test", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "bootstrap-write-"));
  fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ scripts: { test: "node --test" } }));
  const result = run(root, ["--json"]);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  const report = JSON.parse(result.stdout);
  assert.ok(report.skills.every((item) => item.action === "copied"));
  assert.equal(report.agents.action, "wrote");
  assert.equal(fs.existsSync(path.join(root, ".agents/skills/_shared/i18n.mjs")), true);
  assert.equal(fs.existsSync(path.join(root, ".agents/skills/oss-ready/SKILL.md")), true);
  assert.equal(fs.existsSync(path.join(root, ".agents/skills/docs-drift/scripts/docs-drift.mjs")), true);
  assert.equal(fs.existsSync(path.join(root, ".agents/skills/bootstrap-kit")), false);
  const agents = fs.readFileSync(path.join(root, "AGENTS.md"), "utf8");
  assert.match(agents, /npm test/);
});

test("existing AGENTS.md is left alone without --force", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "bootstrap-keep-"));
  fs.writeFileSync(path.join(root, "AGENTS.md"), "# keep me\n");
  const result = run(root, ["--json"]);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  const report = JSON.parse(result.stdout);
  assert.equal(report.agents.action, "skipped");
  assert.equal(fs.readFileSync(path.join(root, "AGENTS.md"), "utf8"), "# keep me\n");
});

test("an existing _shared folder gets the missing helper without replacing local files", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "bootstrap-shared-"));
  const shared = path.join(root, ".agents/skills/_shared");
  const local = path.join(shared, "local.mjs");
  const helper = path.join(shared, "i18n.mjs");
  fs.mkdirSync(shared, { recursive: true });
  fs.writeFileSync(local, "export const local = true;\n");
  fs.writeFileSync(path.join(root, "README.md"), "```sh\nnode demo.mjs\n```\n");
  fs.writeFileSync(path.join(root, "demo.mjs"), "");

  const preview = run(root, ["--dry-run", "--json"]);
  assert.equal(preview.status, 0, preview.stderr);
  const sharedPlan = JSON.parse(preview.stdout).skills.find((entry) => entry.name === "_shared");
  assert.equal(sharedPlan.action, "would-copy");
  assert.equal(fs.existsSync(helper), false);

  const boot = run(root, ["--json"]);
  assert.equal(boot.status, 0, boot.stderr || boot.stdout);
  assert.equal(fs.readFileSync(local, "utf8"), "export const local = true;\n");
  const checker = path.join(root, ".agents/skills/docs-drift/scripts/docs-drift.mjs");
  const check = spawnSync(process.execPath, [checker, root, "--json"], { encoding: "utf8" });
  assert.equal(check.status, 0, check.stderr || check.stdout);
  assert.equal(JSON.parse(check.stdout).summary.checked, 1);

  fs.appendFileSync(helper, "// local customization\n");
  const again = run(root, ["--json"]);
  assert.equal(again.status, 0, again.stderr || again.stdout);
  assert.ok(JSON.parse(again.stdout).skills.every((entry) => entry.action === "skipped"));
  assert.match(fs.readFileSync(helper, "utf8"), /local customization/);
});

test("a conflicting _shared file stops the install before writing skills or AGENTS.md", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "bootstrap-conflict-"));
  const skills = path.join(root, ".agents/skills");
  fs.mkdirSync(skills, { recursive: true });
  fs.writeFileSync(path.join(skills, "_shared"), "keep me");
  const result = run(root, ["--json"]);
  assert.equal(result.status, 1);
  assert.match(JSON.parse(result.stdout).error, /_shared\/i18n\.mjs/);
  assert.equal(fs.readFileSync(path.join(skills, "_shared"), "utf8"), "keep me");
  assert.deepEqual(fs.readdirSync(skills), ["_shared"]);
  assert.equal(fs.existsSync(path.join(root, "AGENTS.md")), false);
});

test("refuses to install into the kit repository itself", () => {
  const result = run(repoRoot, ["--json", "--lang", "en"]);
  assert.equal(result.status, 1);
  const report = JSON.parse(result.stdout);
  assert.equal(report.ok, false);
  assert.match(report.error, /own repository/i);
});

test("copied skills can run oss-ready from the destination", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "bootstrap-e2e-"));
  fs.writeFileSync(path.join(root, "LICENSE"), "MIT\n");
  fs.writeFileSync(path.join(root, "README.md"), `${"A public maintainer kit. ".repeat(20)}\n`);
  fs.writeFileSync(path.join(root, "CONTRIBUTING.md"), "ok\n");
  fs.writeFileSync(path.join(root, "SECURITY.md"), "ok\n");
  const boot = run(root, ["--json"]);
  assert.equal(boot.status, 0, boot.stderr || boot.stdout);
  const checker = path.join(root, ".agents/skills/oss-ready/scripts/oss-ready.mjs");
  const result = spawnSync(process.execPath, [checker, root, "--json"], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  const report = JSON.parse(result.stdout);
  assert.equal(report.ok, true);
});

test("--lang zh drafts a Chinese AGENTS.md", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "bootstrap-zh-"));
  const result = run(root, ["--json", "--lang", "zh"]);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  const agents = fs.readFileSync(path.join(root, "AGENTS.md"), "utf8");
  assert.match(agents, /项目概览/);
  assert.match(agents, /必须使用的 skill/);
});
