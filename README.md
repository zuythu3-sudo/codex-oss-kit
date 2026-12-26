# codex-oss-kit

[English](README.md) | [简体中文](README.zh-CN.md)

[![CI](https://github.com/zuythu3-sudo/codex-oss-kit/actions/workflows/ci.yml/badge.svg)](https://github.com/zuythu3-sudo/codex-oss-kit/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

Check the commands in a contributor guide before someone copies a broken example. This kit also checks repository setup and gives Codex local skills for issue triage, pull request review and release notes.

**[Try it in your browser](https://zuythu3-sudo.github.io/codex-oss-kit/?lang=en) · [See a real documentation fix](examples/reports/docs-drift.md) · [Use in GitHub Actions](#github-action)**

## Check your repository

Run this in the root of a repository you maintain with Node.js 18+ and npm. It downloads a pinned checker into the npm cache and checks README.md, CONTRIBUTING.md, AGENTS.md and language variants such as README.zh-CN.md. It leaves your files alone. No Codex account or API key is required.

```sh
npx --yes --package=github:zuythu3-sudo/codex-oss-kit#ee5b19f4d609d51c059b96a6c17929c460f8e7b4 docs-drift . --require-checks --guides
```

The checker reports each guide separately. In [ReproPack](https://github.com/zuythu3-sudo/repropack/tree/179ed79e35bea01c152f5137c6d457952c274ff9), the README shows end-user commands, while [AGENTS.md](https://github.com/zuythu3-sudo/repropack/blob/179ed79e35bea01c152f5137c6d457952c274ff9/AGENTS.md#L26-L30) has five checkable script calls and [CONTRIBUTING.md](https://github.com/zuythu3-sudo/repropack/blob/179ed79e35bea01c152f5137c6d457952c274ff9/CONTRIBUTING.md#L27-L30) has four. A missing script in any guide or zero project commands across all guides makes this command exit with code 1.

Remove `--guides` to check only the README, or replace it with `--file docs/guide.md` to select one file.

## Try the example

On the [browser checker](https://zuythu3-sudo.github.io/codex-oss-kit/?lang=en), try the suggested edit on line 6, then undo it or copy the corrected README. Enter a public GitHub repository and select one guide, or open local files without uploading them. The browser checks package scripts against up to two package.json files.

[![The browser checker flags a build script missing from the web package and offers a correction](https://zuythu3-sudo.github.io/codex-oss-kit/preview.png)](https://zuythu3-sudo.github.io/codex-oss-kit/?lang=en)

From a checkout of this repository, run the demo with Node.js 18+ and npm. No dependency install or API key is needed.

```sh
npm run demo
```

The root package defines `build`. The guide tells readers to enter `web` first, where the script is called `bundle`. The demo checks the [broken guide](examples/docs-drift/README.md#L13) and [corrected guide](examples/docs-drift/fixed.md#L13) without executing their commands.

```text
[FAIL] README.md:13 [web] npm run build — package.json has no scripts.build
[PASS] fixed.md:13 [web] npm run bundle — package.json scripts.bundle exists
```

The first failure is intentional. The demo exits successfully when both outcomes match. The example manifests are test fixtures and omit the web app and bundler.

## Inspect a guide from a kit checkout

Run these from the kit checkout. Replace `.` with the path to a repository you own or are authorized to maintain.

```sh
node .agents/skills/docs-drift/scripts/docs-drift.mjs . --require-checks
node .agents/skills/docs-drift/scripts/docs-drift.mjs . --file README.zh-CN.md --json
```

- The default input is the root README. `--file` selects one Markdown guide relative to the repository root. In `--json` output, each entry in `findings` with `kind: "ignored"` includes the source line, working directory and reason in `detail`.
- `--guides` reads only matching files at the root. Translations use two-letter language codes with optional regional or script subtags. In JSON, see `guides[].summary` for per-file counts and `findings[].file` for each location.
- For `npx` followed by the exact local package name, the CLI checks the package's unambiguous `bin` entry file. External packages, version selectors and potentially unbuilt targets are skipped. This does not check npm publication or run the binary.
- A missing `build` in `npm ci && cd web && npm run build` is reported against `web/package.json`. Simple `&&` chains and backslash continuations retain source line numbers. Each fenced example starts at the root.
- Use `--require-checks` in CI to fail if the guide has no checkable project command. An install or a successful `cd` alone is insufficient. Without the flag an empty check prints a notice and exits successfully. JSON includes `summary.projectCommands` and `summary.ignored`.
- A missing directory produces one failure. A dynamic path, a path outside the checkout or a new clone leaves the remaining commands in that block unchecked. Look at the ignored count, especially if the report shows zero checks.
- Package selectors such as `--workspace` and `--prefix` are skipped. Use a literal `cd` to make the directory explicit. Static checks cannot confirm runtime behavior or interpret arbitrary shell programs.

In a [replay of a database guide fix](examples/reports/docs-drift.md), the checker found the missing npm script on line 260. The same eight checks passed after the manifest was corrected.

## Maintainer skills

Ask Codex to use `$docs-drift` when changing setup instructions. For example, ask it to inspect the guide, identify the file and line for each mismatch, suggest the smallest change and rerun the check. The scripts work independently of Codex. Review drafts before posting anything to GitHub.

| Skill | Job | Kind |
| --- | --- | --- |
| `$oss-ready` | Score a repo 0–100 (license, README, security policy, `AGENTS.md`, templates, skills, CI, git activity) with a fix for every missed check | Local script |
| `$docs-drift` | Check README commands against npm/yarn/pnpm/bun, Node, Python, Make, Cargo, Go, and local scripts | Local script |
| `$issue-triage` | Draft labels and a first reply | Draft only |
| `$pr-first-pass` | Summarize a PR and list risks | Draft only |
| `$release-notes` | Draft changelog text from git history | Draft only |
| `$bootstrap-kit` | Install the skills into another checkout you own | Local script |

## Run the test suite and repository checks

```bash
npm run check
```

Chinese or English reports:

```bash
node .agents/skills/oss-ready/scripts/oss-ready.mjs . --lang zh
node .agents/skills/oss-ready/scripts/oss-ready.mjs . --lang en
```

`--lang` accepts `en` or `zh`. If omitted, the tools follow `LANG` / `LC_ALL`. JSON output stays English so scripts can rely on it.

Every oss-ready check carries a weight (they sum to 100). The report ends with a score and grade, and each missed check prints one concrete fix with the points it is worth. Gate CI on it with `--min-score`:

```bash
node .agents/skills/oss-ready/scripts/oss-ready.mjs . --min-score 80
```

Saved sample reports:

- [English](examples/sample-oss-ready.en.txt)
- [中文](examples/sample-oss-ready.zh.txt)

## Install into another repository

For one standalone checker, copy the entire [docs-drift](.agents/skills/docs-drift) or [oss-ready](.agents/skills/oss-ready) folder from the current main branch into your project's `.agents/skills/` directory. Both work offline with Node.js 18+.

To install all five maintainer skills, run the preview in the target repository first. Run the second command to write the files. Only use this on a repository you own or are authorized to maintain.

```bash
npx --yes github:zuythu3-sudo/codex-oss-kit#ee5b19f4d609d51c059b96a6c17929c460f8e7b4 . --dry-run
npx --yes github:zuythu3-sudo/codex-oss-kit#ee5b19f4d609d51c059b96a6c17929c460f8e7b4 .
```

Existing `AGENTS.md` and skill folders are left alone unless you pass `--force`. The installer refuses to copy the kit into itself.

## GitHub Action

```yaml
- uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7
  with:
    fetch-depth: 0
    persist-credentials: false
- uses: zuythu3-sudo/codex-oss-kit@ee5b19f4d609d51c059b96a6c17929c460f8e7b4
  with:
    checks: all
    lang: auto
    docs-guides: 'true'
    require-checks: 'true'
```

Replace `docs-guides` with `docs-file: docs/guide.md` to check one guide. Omit both inputs to check only the README.

The example requires at least one checkable project command. Omit `require-checks` to allow guides with no local commands. The older v0.5.0 tag ignores this input and can miss scripts after `npm ci &&`.

`checks` is `all`, `oss-ready`, or `docs-drift`. `lang` is `auto`, `en`, or `zh`. `min-score` (default `0`) fails the job when the oss-ready score drops below it. Reports appear in the job summary. The Action does not call a model API.

A copy-paste workflow is in [`examples/maintainer-check.yml`](examples/maintainer-check.yml).

## Scope

- Local read-only checks and draft text
- Only for repositories you own or are authorized to maintain
- GitHub comments, labels, and releases stay human-gated

## Where the kit runs

- [This repository's CI](https://github.com/zuythu3-sudo/codex-oss-kit/actions/workflows/ci.yml) runs tests on Ubuntu and Windows.
- [ReproPack](https://github.com/zuythu3-sudo/repropack/blob/179ed79e35bea01c152f5137c6d457952c274ff9/.github/workflows/ci.yml#L62-L75), another project by the same maintainer, uses v0.3.3 to run both checks in Chinese. [View the job](https://github.com/zuythu3-sudo/repropack/actions/runs/31704417657/job/94461250382).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) or [CONTRIBUTING.zh-CN.md](CONTRIBUTING.zh-CN.md).

## License

[MIT](LICENSE)
