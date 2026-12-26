import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "..");
const checker = path.join(repoRoot, ".agents/skills/docs-drift/scripts/docs-drift.mjs");

function run(cwd, args = []) {
  return spawnSync(process.execPath, [checker, cwd, "--json", ...args], {
    encoding: "utf8",
  });
}

test("--lang zh localizes the summary", () => {
  const result = spawnSync(
    process.execPath,
    [checker, repoRoot, "--lang", "zh"],
    { encoding: "utf8" },
  );
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /已检查/);
});

test("self README local commands exist", () => {
  const result = run(repoRoot);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  const report = JSON.parse(result.stdout);
  assert.equal(report.ok, true);
  assert.ok(report.summary.checked >= 2);
});

test("stale npm script is reported", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "docs-drift-"));
  fs.writeFileSync(
    path.join(root, "package.json"),
    JSON.stringify({ scripts: { test: "node --test" } }),
  );
  fs.writeFileSync(
    path.join(root, "README.md"),
    ["# demo", "", "```bash", "npm run missing-script", "```", ""].join("\n"),
  );
  const result = run(root);
  assert.equal(result.status, 1);
  const report = JSON.parse(result.stdout);
  assert.equal(report.ok, false);
  assert.ok(report.findings.some((item) => item.ok === false && item.kind === "pkg-run"));
});

function writeReadme(root, commands) {
  fs.mkdirSync(root, { recursive: true });
  fs.writeFileSync(
    path.join(root, "README.md"),
    ["# demo", "", "```bash", ...commands, "```", ""].join("\n"),
  );
}

test("make, python, cargo, go, and local scripts are checked", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "docs-drift-poly-"));
  writeReadme(root, [
    "make release",
    "python tools/check.py",
    "pytest",
    "pip install -r requirements.txt",
    "cargo test",
    "go test ./...",
    "./scripts/setup.sh",
  ]);
  fs.writeFileSync(path.join(root, "Makefile"), "release:\n\techo ok\n");
  fs.mkdirSync(path.join(root, "tools"));
  fs.writeFileSync(path.join(root, "tools/check.py"), "print('ok')\n");
  fs.mkdirSync(path.join(root, "tests"));
  fs.writeFileSync(path.join(root, "tests/test_demo.py"), "def test_ok():\n    assert True\n");
  fs.writeFileSync(path.join(root, "requirements.txt"), "pytest\n");
  fs.writeFileSync(path.join(root, "Cargo.toml"), "[package]\nname = \"demo\"\n");
  fs.writeFileSync(path.join(root, "go.mod"), "module example.com/demo\n");
  fs.mkdirSync(path.join(root, "scripts"));
  fs.writeFileSync(path.join(root, "scripts/setup.sh"), "#!/bin/sh\n");

  const result = run(root);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  const report = JSON.parse(result.stdout);
  assert.equal(report.ok, true);
  assert.equal(report.summary.fail, 0);
});

test("stale make, python, cargo, and script commands fail", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "docs-drift-stale-"));
  writeReadme(root, [
    "make missing",
    "python missing.py",
    "cargo test",
    "./bin/setup.sh",
  ]);
  fs.writeFileSync(path.join(root, "Makefile"), "build:\n\techo ok\n");
  const result = run(root);
  assert.equal(result.status, 1);
  const report = JSON.parse(result.stdout);
  const kinds = report.findings.filter((item) => !item.ok).map((item) => item.kind);
  assert.ok(kinds.includes("make"));
  assert.ok(kinds.includes("python-file"));
  assert.ok(kinds.includes("cargo"));
  assert.ok(kinds.includes("local-bin"));
});

test("go run . and go run ./ resolve to the repo root", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "docs-drift-gorun-"));
  writeReadme(root, ["go run .", "go run ./"]);
  fs.writeFileSync(path.join(root, "main.go"), "package main\nfunc main() {}\n");
  const result = run(root);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  const report = JSON.parse(result.stdout);
  const goRun = report.findings.filter((item) => item.kind === "go-run");
  assert.equal(goRun.length, 2);
  assert.ok(goRun.every((item) => item.ok));
});

test("empty tests directory is not a pytest layout", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "docs-drift-empty-tests-"));
  writeReadme(root, ["pytest"]);
  fs.mkdirSync(path.join(root, "tests"));
  const result = run(root);
  assert.equal(result.status, 1);
  const report = JSON.parse(result.stdout);
  const pytest = report.findings.find((item) => item.kind === "pytest");
  assert.equal(pytest.ok, false);
  assert.match(pytest.detail, /Python test files/);
});

test("pytest.ini or tests/test_*.py is a pytest layout", () => {
  const withIni = fs.mkdtempSync(path.join(os.tmpdir(), "docs-drift-pytest-ini-"));
  writeReadme(withIni, ["pytest"]);
  fs.writeFileSync(path.join(withIni, "pytest.ini"), "[pytest]\n");
  const iniResult = run(withIni);
  assert.equal(iniResult.status, 0, iniResult.stderr || iniResult.stdout);
  assert.equal(JSON.parse(iniResult.stdout).ok, true);

  const withFile = fs.mkdtempSync(path.join(os.tmpdir(), "docs-drift-pytest-file-"));
  writeReadme(withFile, ["python -m pytest"]);
  fs.mkdirSync(path.join(withFile, "tests"));
  fs.writeFileSync(path.join(withFile, "tests/test_demo.py"), "def test_ok():\n    pass\n");
  const fileResult = run(withFile);
  assert.equal(fileResult.status, 0, fileResult.stderr || fileResult.stdout);
  assert.equal(JSON.parse(fileResult.stdout).ok, true);
});

test("bun test does not require scripts.test", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "docs-drift-bun-"));
  writeReadme(root, ["bun test"]);
  fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "demo" }));
  const result = run(root);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  const report = JSON.parse(result.stdout);
  const finding = report.findings.find((item) => item.kind === "bun-test");
  assert.equal(finding.ok, true);
});

test("npm start and yarn build check package.json scripts", () => {
  const okRoot = fs.mkdtempSync(path.join(os.tmpdir(), "docs-drift-scripts-ok-"));
  writeReadme(okRoot, ["npm start", "yarn build"]);
  fs.writeFileSync(
    path.join(okRoot, "package.json"),
    JSON.stringify({ scripts: { start: "node server.js", build: "echo build" } }),
  );
  const okResult = run(okRoot);
  assert.equal(okResult.status, 0, okResult.stderr || okResult.stdout);
  const okReport = JSON.parse(okResult.stdout);
  assert.equal(okReport.ok, true);
  assert.equal(okReport.findings.filter((item) => item.kind === "pkg-run").length, 2);

  const badRoot = fs.mkdtempSync(path.join(os.tmpdir(), "docs-drift-scripts-bad-"));
  writeReadme(badRoot, ["npm start", "yarn build"]);
  fs.writeFileSync(
    path.join(badRoot, "package.json"),
    JSON.stringify({ scripts: { test: "node --test" } }),
  );
  const badResult = run(badRoot);
  assert.equal(badResult.status, 1);
  const badReport = JSON.parse(badResult.stdout);
  const failed = badReport.findings.filter((item) => !item.ok);
  assert.equal(failed.length, 2);
  assert.ok(failed.every((item) => item.kind === "pkg-run"));
});

test("the demo catches a root-only script and accepts the actual web script", () => {
  const demo = path.join(repoRoot, "examples", "docs-drift");
  const broken = run(demo);
  assert.equal(broken.status, 1, broken.stdout);
  const failures = JSON.parse(broken.stdout).findings.filter((f) => !f.ok);
  assert.equal(failures.length, 1);
  assert.equal(failures[0].command, "npm run build");
  assert.equal(failures[0].line, 13);
  assert.equal(failures[0].cwd, "web");
  const fixed = run(demo, ["--file", "fixed.md"]);
  assert.equal(fixed.status, 0, fixed.stdout);
  const report = JSON.parse(fixed.stdout);
  assert.equal(report.readme, "fixed.md");
  assert.ok(report.findings.some((f) => f.command === "npm run bundle" && f.ok));
});

test("nested docs after other languages flag missing scripts with arguments", (t) => {
  const dir = tempRepo(t);
  const guide = path.join(dir, "docs", "guide.md");
  fs.mkdirSync(path.dirname(guide));
  const lines = [
    "```sql", "npm run not-a-command", "```", "", "Setup", "",
    "~~~bash", "$ npm run db:create-migration -- --name demo", "~~~",
  ];
  fs.writeFileSync(guide, lines.join("\r\n"));
  const args = ["--file=docs/guide.md"];
  const missing = run(dir, args);
  assert.equal(missing.status, 1, missing.stdout);
  const report = JSON.parse(missing.stdout);
  assert.equal(report.findings.length, 1);
  assert.equal(report.findings[0].line, 8);
  assert.match(report.findings[0].detail, /scripts.db:create-migration/);
  writeScripts(dir, { "db:create-migration": "node create.js" });
  const working = run(dir, args);
  assert.equal(working.status, 0, working.stdout);
  assert.equal(JSON.parse(working.stdout).summary.checked, 1);
});

function tempRepo(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "docs-drift-cwd-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function writeScripts(dir, scripts) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ scripts }));
}

test("directory changes apply to chained commands, files and Make targets, then reset", (t) => {
  const dir = tempRepo(t);
  const child = path.join(dir, "my app");
  writeScripts(dir, { root: "echo root" });
  writeScripts(child, { "dev.local": "node main.js" });
  fs.writeFileSync(path.join(child, "main.js"), "throw Error('must never run')");
  fs.writeFileSync(path.join(child, "Makefile"), "build:\n\techo built\n");
  writeReadme(dir, [
    'cd "my app" && npm run dev.local', "node main.js", "make build",
    "cd ..", "npm run root", "cd 'my app'", "```", "```sh", "npm run root",
  ]);
  const result = run(dir);
  assert.equal(result.status, 0, result.stdout);
  const findings = JSON.parse(result.stdout).findings;
  assert.deepEqual(findings.filter((f) => f.kind === "pkg-run").map((f) => f.cwd), ["my app", ".", "."]);
  assert.equal(findings.find((f) => f.command === "node main.js").cwd, "my app");
});

test("a missing cd produces one error, dynamic paths never fall back to root", (t) => {
  const dir = tempRepo(t);
  writeReadme(dir, [
    "cd missing && npm run compile", "node no.js", "```", "```sh",
    "cd <my-project>", "npm run dev", "```", "```sh",
    "cd $APP_DIR", "npm test", "```", "```sh", "cd ..", "npm test",
  ]);
  const result = run(dir);
  assert.equal(result.status, 1);
  const failures = JSON.parse(result.stdout).findings.filter((f) => !f.ok);
  assert.deepEqual(failures.map((f) => f.command), ["cd missing"]);
});

test("reject missing, non-Markdown and outside input instead of checking README", (t) => {
  const dir = tempRepo(t);
  writeReadme(dir, []);
  writeScripts(dir, {});
  for (const value of ["--file", "--file=", "--file=package.json", "--file=../guide.md", "--file=no.md"]) {
    const result = run(dir, [value]);
    assert.equal(result.status, 1);
    assert.ok(JSON.parse(result.stdout).error);
  }
});

test("directory links cannot move the check or the input outside the checkout", (t) => {
  const dir = tempRepo(t);
  const other = tempRepo(t);
  writeReadme(other, ["npm test"]);
  fs.symlinkSync(other, path.join(dir, "linked"), "junction");
  writeReadme(dir, ["cd linked", "npm test"]);
  const result = run(dir);
  assert.equal(result.status, 0, result.stdout);
  assert.equal(JSON.parse(result.stdout).summary.checked, 0);
  assert.equal(run(dir, ["--file", "linked/README.md"]).status, 1);
});

test("a freshly cloned example does not require a nested checkout", (t) => {
  const dir = tempRepo(t);
  writeReadme(dir, [
    "git clone https://example.org/example.git", "cd example", "npm test",
    "```", "```sh", "npm run test-web", "npm run constructor",
  ]);
  writeScripts(dir, { "test-web": "node --test" });
  const report = JSON.parse(run(dir).stdout);
  assert.deepEqual(report.findings.filter((f) => !f.ok).map((f) => f.command), ["npm run constructor"]);
  assert.equal(report.summary.checked, 2);
});

test("script names end at shell operators and retain test prefixes", (t) => {
  const dir = tempRepo(t);
  writeReadme(dir, ["pnpm test:watch", "npm run --silent test:watch", "npm run gone&&echo ok", "yarn gone;"]);
  writeScripts(dir, { "test:watch": "node --test --watch" });
  const report = JSON.parse(run(dir).stdout);
  assert.equal(report.summary.checked, 4);
  assert.deepEqual(report.findings.filter(f => f.kind !== "ignored").map(f => f.ok), [true, true, false, false]);
});

test("npm ci does not hide a missing build script on the same line", (t) => {
  const dir = tempRepo(t);
  writeReadme(dir, ["npm ci && npm run build"]);
  writeScripts(dir, {});
  const broken = run(dir);
  assert.equal(broken.status, 1, broken.stdout);
  const failures = JSON.parse(broken.stdout).findings.filter((f) => !f.ok);
  assert.deepEqual(failures.map((f) => [f.command, f.line, f.cwd]), [["npm run build", 4, "."]]);

  writeScripts(dir, { build: "node build.js" });
  const fixed = run(dir, ["--require-checks"]);
  assert.equal(fixed.status, 0, fixed.stdout);
  const { summary } = JSON.parse(fixed.stdout);
  assert.equal(summary.projectCommands, 1);
  assert.equal(summary.ignored, 1);
});

test("--require-checks excludes installs, external paths and directory changes", (t) => {
  const dir = tempRepo(t);
  fs.mkdirSync(path.join(dir, "web"));
  writeReadme(dir, ["npm install", "pip install pytest", "node ../app.js", "python ../app.py", "cd web"]);
  const normal = run(dir);
  assert.equal(normal.status, 0, normal.stdout);
  const { summary } = JSON.parse(normal.stdout);
  assert.equal(summary.ignored, 4);
  assert.equal(summary.checked, 1);
  assert.equal(summary.projectCommands, 0);
  assert.equal(summary.fail, 0);

  const strict = run(dir, ["--require-checks"]);
  assert.equal(strict.status, 1, strict.stdout);
  const report = JSON.parse(strict.stdout);
  assert.equal(report.ok, false);
  assert.ok(report.error);
  assert.deepEqual(report.summary, summary);
});

test("--require-checks applies to the selected guide even when README has a check", (t) => {
  const dir = tempRepo(t);
  writeScripts(dir, { test: "node --test" });
  writeReadme(dir, ["npm test"]);
  const guide = path.join(dir, "guide.md");
  const args = ["--file", "guide.md", "--require-checks"];
  fs.writeFileSync(guide, "~~~sh\nnpm ci\n~~~\n");
  const empty = run(dir, args);
  assert.equal(empty.status, 1, empty.stdout);
  assert.equal(JSON.parse(empty.stdout).readme, "guide.md");
  fs.writeFileSync(guide, "~~~sh\nnpm test\n~~~\n");
  assert.equal(run(dir, args).status, 0);
});

test("package selectors skip root checks only before the script argument separator", (t) => {
  const dir = tempRepo(t);
  writeScripts(dir, { build: "node build.js" });
  writeReadme(dir, [
    "npm run build --workspace web", "npm run build --prefix=web", "npm run build -w web",
    "npm run build -- --workspace web", "npm run missing -- --prefix=web",
  ]);
  const { findings } = JSON.parse(run(dir).stdout);
  assert.deepEqual(findings.map((f) => f.kind), ["ignored", "ignored", "ignored", "pkg-run", "pkg-run"]);
  assert.deepEqual(findings.slice(-2).map((f) => f.ok), [true, false]);
});

test("quoted script names and install-like prefixes are matched in full", (t) => {
  const dir = tempRepo(t);
  writeScripts(dir, { "build site": "node build.js", "ci:verify": "node --test" });
  writeReadme(dir, ['npm run "build site"', "npm run 'build docs'", "pnpm ci:verify", "yarn install:prod"]);
  const { findings } = JSON.parse(run(dir).stdout);
  assert.ok(findings.every((f) => f.kind === "pkg-run"));
  assert.deepEqual(findings.map((f) => f.ok), [true, false, true, false]);
});

test("file checks never truncate a longer suffix and recognize CommonJS entry points", (t) => {
  const dir = tempRepo(t);
  for (const file of ["app.js", "app.py", "setup.sh", "cli.cjs"]) {
    fs.writeFileSync(path.join(dir, file), "");
  }
  writeReadme(dir, [
    "node app.json", "node app.js.old", "python app.pyi", "bash setup.sh.old",
    "node cli.cjs", "node missing.cjs",
  ]);
  const { findings, summary } = JSON.parse(run(dir).stdout);
  assert.equal(summary.ignored, 4);
  const checked = findings.filter((f) => f.kind !== "ignored");
  assert.deepEqual(checked.map((f) => [f.command, f.ok]), [["node cli.cjs", true], ["node missing.cjs", false]]);
});

test("lifecycle commands require nonblank string scripts, including the restart fallback", (t) => {
  const dir = tempRepo(t);
  writeScripts(dir, { test: "  ", start: 42, restart: "", stop: true });
  writeReadme(dir, ["npm test", "npm run test", "npm start", "npm restart", "npm stop"]);
  assert.equal(JSON.parse(run(dir).stdout).summary.fail, 5);
  writeScripts(dir, { start: "node server.js" });
  writeReadme(dir, ["npm restart"]);
  assert.equal(run(dir, ["--require-checks"]).status, 0);
});

test("invalid arguments cannot silently select the default README", (t) => {
  const dir = tempRepo(t);
  writeReadme(dir, []);
  for (const args of [["--require-check"], ["guide.md"], ["--file", "guide.md", "--file=README.md"]]) {
    const result = run(dir, args);
    assert.equal(result.status, 1, args.join(" "));
    assert.ok(JSON.parse(result.stdout).error);
  }
});
