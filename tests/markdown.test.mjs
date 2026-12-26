import test from "node:test";
import assert from "node:assert/strict";
import { examples } from "../.agents/skills/docs-drift/scripts/markdown.mjs";

function read(...lines) {
  const doc = ["```sh", ...lines, "```"].join("\r\n");
  return [...examples(doc)][0];
}

test("split long && chains, preserve source lines and discard shell comments", () => {
  assert.deepEqual(read(
    "$ npm ci && npm run build&&cd web && pnpm test  # && yarn fake",
    " # npm run ignored", "PS> npm.cmd test && yarn dev", "npm run gone&&echo ok",
  ), [
    { line: 2, command: "npm ci" },
    { line: 2, command: "npm run build" },
    { line: 2, command: "cd web" },
    { line: 2, command: "pnpm test" },
    { line: 4, command: "npm.cmd test" },
    { line: 4, command: "yarn dev" },
    { line: 5, command: "npm run gone" },
    { line: 5, command: "echo ok" },
  ]);
});

test("do not split quoted, escaped or commented examples", () => {
  const quoted = 'echo "text \\" # && npm run fake"';
  const escaped = "echo hello\\&\\& npm run fake";
  const single = "echo 'a # b && npm run fake'";
  assert.deepEqual(read(
    quoted + " && npm test", single + " && " + escaped + " && pnpm build",
    "npm run tag -- url#anchor # && npm run fake", "$ # npm run fake",
  ).map(item => item.command), [
    quoted, "npm test", single, escaped, "pnpm build", "npm run tag -- url#anchor",
  ]);
});

test("line continuations keep the start line of each command and preserve split words", () => {
  assert.deepEqual(read(
    "$ npm ci && \\",
    "   cd web && npm run bui\\",
    "ld && \\",
    "   pnpm test # comment ending in \\",
    "npm run dev",
  ), [
    { line: 2, command: "npm ci" },
    { line: 3, command: "cd web" },
    { line: 3, command: "npm run build" },
    { line: 5, command: "pnpm test" },
    { line: 6, command: "npm run dev" },
  ]);
});

test("nested shell syntax and here-documents never introduce extra script calls", () => {
  const rows = read(
    'echo "$(printf "%s && npm run fake" x)"',
    "echo $(echo a && npm run fake)",
    "echo `printf a && npm run fake`",
    'echo "multiline', "npm run fake", 'example" && npm run real',
    "(echo nested", "npm run fake", ")",
    "echo x | cat && npm run fake",
    "cat <<'EOF'", "npm run fake", "EOF",
  );
  assert.deepEqual(rows.filter(item => item.command.startsWith("npm")), [{ line: 7, command: "npm run real" }]);
});

test("non-shell blocks, unclosed continuations and quotes never leak to another fence", () => {
  const doc = [
    "```json", "npm run ignored", "```",
    "```sh", "npm run incomplete \\", "```",
    "~~~bash", "echo 'start", "npm run fake", "~~~",
    "~~~~powershell", "PS> npm.cmd test && yarn dev", "~~~~",
  ].join("\n");
  assert.deepEqual([...examples(doc)], [[], [], [
    { line: 12, command: "npm.cmd test" }, { line: 12, command: "yarn dev" },
  ]]);
});

test("PowerShell backticks escape and continue lines outside single quotes", () => {
  for (const shell of ["pwsh", "powershell"]) {
    const doc = [
      "~~~" + shell, "PS> npm ci `", "  --offline", "npm run missing",
      "echo '`' && npm test", 'echo "escaped `" && npm run fake" && yarn dev',
      "npm run bui`", "ld", "~~~",
    ].join("\r\n");
    const [rows] = examples(doc);
    assert.deepEqual(rows.filter(r => /^(npm|yarn)/.test(r.command)), [
      { line: 2, command: "npm ci   --offline" },
      { line: 4, command: "npm run missing" },
      { line: 5, command: "npm test" },
      { line: 6, command: "yarn dev" },
      { line: 7, command: "npm run build" },
    ]);
  }
});

test("resume after here-strings and simple here-documents without checking their contents", () => {
  const rows = read(
    'cat <<<"hello && npm run fake"', "npm test",
    "cat <<'END'", "npm run fake", " END", "npm run fake", "END", "npm run build",
    "cat <<-EOF", "\tnpm run fake", "\tEOF", "npm run missing",
    'cat << "DOC"', "npm run fake", "DOC", "npm run lint",
    "cat <<EOF", "npm run fake",
  );
  assert.deepEqual(rows.filter(r => r.command.startsWith("npm")), [
    { line: 3, command: "npm test" }, { line: 9, command: "npm run build" },
    { line: 13, command: "npm run missing" }, { line: 17, command: "npm run lint" },
  ]);
  assert.deepEqual(read("cat <<X <<Y", "npm run fake", "X", "npm run fake", "Y"), []);
  assert.deepEqual(read("cat <<EOF", "continued\\", "EOF", "npm run fake").filter(r => r.command.startsWith("npm")), []);
});
