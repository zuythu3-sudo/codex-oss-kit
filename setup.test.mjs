import test from "node:test";
import assert from "node:assert/strict";
import { setup } from "./setup.mjs";

test("a shared guide, strictness, language and immutable revision agree across CLI and CI", () => {
  for (const name of ["AGENTS.md", "README.md", "CONTRIBUTING.md"]) {
    for (const strict of [true, false]) {
      const { command, yaml, reviewPath } = setup(name, { strict, zh: true });
      const pin = command.match(/codex-oss-kit#([a-f0-9]{40}) /)?.[1];
      assert.ok(pin && yaml.includes("codex-oss-kit@" + pin));
      assert.ok(command.endsWith("--file " + name + " --lang zh"));
      assert.ok(yaml.includes("docs-file: " + name));
      assert.ok(yaml.includes("lang: zh"));
      assert.equal(command.includes("--require-checks"), strict);
      assert.ok(yaml.includes("require-checks: '" + strict + "'"));
      assert.ok(yaml.includes("contents: read") && yaml.includes("persist-credentials: false"));
      assert.equal(reviewPath, false);
    }
  }
});

test("whole-project mode never mixes single and multiple documents", () => {
  const { command, yaml, reviewPath } = setup("notes.md", { all: true, local: true });
  assert.match(command, /--guides --lang en$/);
  assert.match(yaml, /docs-guides: 'true'/);
  assert.doesNotMatch(command + yaml, /notes\.md|--file|docs-file/);
  assert.equal(reviewPath, false);
});

test("untrusted filenames cannot add shell or YAML syntax", () => {
  for (const name of ["a;cmd.md", "--output.md", "$VAR.md", "two words.md", "bad\nrun: other.md", "../doc.md", "input.txt"]) {
    const { command, yaml, reviewPath } = setup(name, { local: true });
    assert.equal(reviewPath, true);
    assert.ok(!command.includes(name) && !yaml.includes(name));
    assert.match(command, /--file README\.md/);
  }
  assert.ok(setup("README.zh-CN.md", { local: true }).command.includes("--file README.zh-CN.md"));
});
