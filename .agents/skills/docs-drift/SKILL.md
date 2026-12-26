---
name: docs-drift
description: Check README and Markdown instructions against files and scripts in an authorized checkout. Use after documentation or package changes and to investigate broken setup instructions. Skip runtime troubleshooting and repositories you lack permission to check.
---

# docs-drift

Find README instructions that no longer match the repository.

## When to use

- README, package.json scripts, or install docs changed
- A new contributor reports that documented commands fail
- Before a release

## Steps

1. Run the checker with Node.js 18 or later. If this skill was installed separately, locate `scripts/docs-drift.mjs` relative to this SKILL.md and use its absolute path in place of the example path. Keep the target repository as the working directory.

```bash
node .agents/skills/docs-drift/scripts/docs-drift.mjs .
node .agents/skills/docs-drift/scripts/docs-drift.mjs . --lang zh
```

JSON output:

```bash
node .agents/skills/docs-drift/scripts/docs-drift.mjs . --json
```

2. Pass `--guides` to check root README, CONTRIBUTING and AGENTS Markdown files and their translations. For a single guide, use `--file docs/guide.md` relative to the repository root. Each fenced example starts at the root. A literal `cd` changes the directory for that example only.
3. List the file, line, working directory and expected script or file for each failure. Check `summary.ignored`. If `summary.projectCommands` is zero and nothing failed, report an inconclusive result. Use `--require-checks` to fail CI in this case.
4. Either fix the documentation or restore the missing script/file.
5. Re-run the checker on the same file. Do not run commands copied from the document.

The script validates fenced commands that look like local project work:

- `npm` / `yarn` / `pnpm` / `bun` scripts
- A plain `npx` call matching the local package name when a unique bin file can be resolved. This checks the local entry point only. Publication and runtime behavior remain unverified.
- `node` and `python` files
- `make` targets
- `cargo test|build|run` when `Cargo.toml` should exist
- `go test|build` when `go.mod` should exist
- `./script` and `bash script.sh`

Simple `&&` chains and backslash continuations are supported. Check `npm ci && cd web && npm test` against the web package. Installs, commands in a new clone and workspace selectors are skipped. A successful directory change alone does not satisfy `--require-checks`.

With `--guides`, `--require-checks` applies to the entire selection. Inspect `guides[].summary` and name each guide with zero project commands separately. Use `findings[].file` and `line` for locations.

## Output format

```markdown
# Docs drift

- Verdict: in sync | drifted | inconclusive
- Broken commands: ...
- Fixes: ...
```

## Rules

- Prefer changing the README if the command is stale.
- Prefer restoring the script if the README is the contract.
- Do not add fake scripts just to silence the checker.
