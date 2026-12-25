import assert from "node:assert/strict";
import test from "node:test";
import { check } from "./engine.mjs";

const root = JSON.stringify({ scripts: { build: "npm run build", test: "node --test" } });
const child = JSON.stringify({ scripts: { bundle: "esbuild", "test:ui": "playwright test" } });
const block = (...commands) => ["```sh", ...commands, "```"].join("\n");

test("the web package cannot inherit a script from the root", () => {
  const doc = block("cd web", "npm run build", "npm run bundle");
  const rows = check(doc, root, child);
  assert.deepEqual(rows[0], {
    line: 3, cwd: "web", command: "npm run build", script: "build",
    status: "fail", available: ["bundle", "test:ui"],
  });
  assert.equal(rows[1].status, "pass");
});

test("skip YAML and SQL, recognize tilde and longer fences, reset after every block", () => {
  const doc = [
    "```yaml", "npm test", "```", "", "~~~~bash", "$ cd web && pnpm test:ui", "~~~~",
    "```sql", "pnpm build", "```", "````pwsh", "PS> npm.cmd test", "````",
  ].join("\r\n");
  const rows = check(doc, root, child);
  assert.deepEqual(rows.map(r => [r.line, r.cwd, r.script, r.status]), [
    [6, "web", "test:ui", "pass"], [12, ".", "test", "pass"],
  ]);
});

test("resolve relative, quoted and nested paths and quoted script names", () => {
  const doc = block('cd "demo project"', "cd .\\web", 'yarn run "test:ui"', "cd ../..", "npm run 'build'");
  const rows = check(doc, root, child, "./demo project/web/");
  assert.deepEqual(rows.map(r => [r.cwd, r.status]), [["demo project/web", "pass"], [".", "pass"]]);
});

test("dynamic, missing, external and cloned directories stay unverified", () => {
  const doc = [
    block("cd $APP && npm test"), block("cd ../outside", "npm test"),
    block("git clone https://example.org/sample.git", "cd sample", "npm run build"),
    block("cd web", "yarn build"), block("cd unlisted", "bun run build"),
  ].join("\n");
  const rows = check(doc, root);
  assert.deepEqual(rows.map(r => r.cwd), ["?", "?", "?", "web", "unlisted"]);
  assert.ok(rows.every(r => r.status === "skip" && !r.available.length));
});

test("distinguish package scripts from package manager operations", () => {
  const doc = block(
    "npm install", "pnpm add foo", "bun test", "yarn workspace bar run build",
    "npm run build -- --flag", "npm run --silent db:create-migration -- --name demo",
    "pnpm test", "yarn build", "bun run build", "bun run test",
  );
  assert.deepEqual(check(doc, root).map(r => r.status), ["pass", "fail", "pass", "pass", "pass", "pass"]);
  assert.deepEqual(check("npm test", root), []);
});

test("only own, nonempty script strings count, regardless of their contents", () => {
  const manifest = '{"scripts":{"constructor":"","x":null,"build":"throw Error()"}}';
  const rows = check(block("npm run constructor", "npm run x", "npm run build", "npm run toString"), manifest);
  assert.deepEqual(rows.map(r => r.status), ["fail", "fail", "pass", "fail"]);
  assert.deepEqual(rows[0].available, ["build"]);
});

test("validation identifies the exact invalid input", () => {
  for (const invalid of ["{", "[]", "null", "42", '{"scripts":[]}']) {
    assert.throws(() => check("", invalid), { message: "root" });
    assert.throws(() => check("", root, invalid), { message: "child" });
  }
  for (const dir of ["", ".", "/web", "C:\\web", "../web", "$WEB"]) {
    assert.throws(() => check("", root, child, dir), { message: "path" });
  }
  assert.deepEqual(check("", root, " ", ""), []);
});
