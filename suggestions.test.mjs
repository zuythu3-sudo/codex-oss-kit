import assert from "node:assert/strict";
import test from "node:test";
import { check } from "./engine.mjs";
import { suggest } from "./suggestions.mjs";

const manifest = names => JSON.stringify({ scripts: Object.fromEntries(names.map(name => [name, "unused"])) });
const block = line => ["```sh", line, "```"].join("\n");
const finding = (line, names) => check(block(line), manifest(names))[0];
const fix = (line, names) => suggest(line, finding(line, names));

test("the example uses only the child package, and the edit passes a second check", () => {
  const doc = block("npm test\ncd web\nnpm run build");
  const root = manifest(["test", "build", "builder"]);
  const child = manifest(["bundle", "test:ui"]);
  const row = check(doc, root, child)[1];
  const result = suggest("npm run build", row);
  assert.deepEqual(result, { command: "npm run bundle", line: "npm run bundle" });
  assert.equal(check(doc.replace(row.command, result.line), root, child)[1].status, "pass");
});

test("one insertion, deletion, substitution or transposition works across managers", () => {
  for (const [manager, typo] of [["npm", "buld"], ["pnpm", "buuild"], ["yarn", "buald"], ["bun", "biuld"]]) {
    const command = manager + " run build";
    assert.deepEqual(fix(manager + " run " + typo, ["lint", "build", "test"]), { command, line: command });
  }
  assert.equal(fix("npm run build", ["builds", "bundle"]).command, "npm run builds");
});

test("replace only the script token, preserving whitespace, literal quotes, arguments and comments", () => {
  const prefix = "  $  cd web &&\t";
  const before = 'pnpm  run --silent "test:iu" -- --tag=test:iu';
  const after = 'pnpm  run --silent "test:ui" -- --tag=test:iu';
  const suffix = "  # test:iu & 说明 \t";
  const line = prefix + before + suffix;
  const [row] = check(block(line), "{}", manifest(["test:ui"]));
  const original = JSON.stringify(row);
  assert.deepEqual(suggest(line, row), { command: after, line: prefix + after + suffix });
  assert.equal(JSON.stringify(row), original);
  assert.equal(fix("\tPS> npm.cmd run 'lnt'  ", ["lint"]).line, "\tPS> npm.cmd run 'lint'  ");
});

test("no guess for ambiguity, weak matches, unknown directories or stale rows", () => {
  for (const names of [["lint", "list"], ["list", "lint"], ["ship"], [], ["litt"]]) {
    assert.equal(fix("npm run litt", names), null);
  }
  assert.equal(fix("npm run bu", ["bun"]), null);
  assert.equal(fix("cd unknown && npm run buidl", ["build"]), null);
  const row = finding("npm run buidl", ["build"]);
  assert.equal(suggest("npm run buidl --changed", row), null);
  assert.equal(suggest("npm run buidl", { ...row, script: "buld" }), null);
  assert.equal(suggest("npm run buidl", { ...row, available: ["buidl", "build"] }), null);
  assert.equal(suggest("npm run buidl", null), null);
});

test("ignore shell syntax, substitutions, shorthand and suspicious names", () => {
  for (const line of [
    "yarn buidl", "pnpm buidl", "npm run buidl && echo test", "npm run buidl | cat",
    "npm run buidl; exit", "npm run buidl -- $HOME", "npm run buidl > file",
    "npm run buidl -- $(date)", "npm run buidl -- `date`", "npm run buidl -- foo\\",
    "npm run buidl\nnext", "npm run buidl -- \u202e", "npm run buidl -- *",
  ]) assert.equal(fix(line, ["build"]), null, line);
  for (const name of ["deploy", "publish", "build:prod", "clean", "db:reset", "constructor", "secret", "test;", "test$", "test\u202e"]) {
    const typo = name.slice(0, -1);
    assert.equal(fix("npm run " + typo, [name]), null, name);
  }
});

test("bound work per finding for long lines, long script names and large manifests", () => {
  assert.equal(fix("npm run buidl #" + "x".repeat(1024), ["build"]), null);
  assert.equal(fix("npm run " + "x".repeat(65), ["x".repeat(64)]), null);
  assert.equal(fix("npm run buidl", ["build", ...Array.from({length: 256}, (_, i) => "extra" + i)]), null);
});
