# Changelog

## Unreleased

- Try package script checks in the [browser demo](https://zuythu3-sudo.github.io/codex-oss-kit/).
- Install `docs-drift` or `oss-ready` as a standalone skill. The full installer now reports missing source folders before it writes any files.

## 0.5.0 — 2026-12-25

### Added

- Check one Markdown guide with `--file` or the GitHub Action's `docs-file` input. Reports include a source line and working directory.
- Run `npm run demo` to compare two versions of the same setup guide. See the [database guide replay](examples/reports/docs-drift.md) for a maintenance case.

### Fixed

- Keep shell commands after YAML, SQL and other fenced blocks. Resolve scripts, files and Make targets after a literal `cd` within the example.
- Copy the language helper when the destination already has a shared skills directory without that file.

## 0.4.0 — 2026-12-23

### Added

- `$oss-ready` now scores the repository 0–100 with a letter grade; every check carries a weight and each missed check prints one concrete fix with its point value (English and Chinese)
- New CI-workflow check (`.github/workflows/*.yml`)
- `--min-score` gate for the CLI and a matching `min-score` input on the GitHub Action
- JSON report gains `score`, `maxScore`, `grade`, `minScore`, and per-check `weight`/`fix`

## 0.3.3 — 2026-08-13

### Changed

- Removed grant/application wording from docs and skill text
- Neutral commit-history check title

## 0.3.2 — 2026-08-13

### Fixed

- `npm test` now lists test files explicitly so Windows Node 18/20 can run them

## 0.3.1 — 2026-08-13

### Fixed

- Regenerated sample reports as UTF-8 without machine-local paths or broken dashes
- Removed stale character counts from the README example
- Aligned the Chinese README with the English Used-by section
- CI now also runs on Node 18, matching `engines`

## 0.3.0 — 2026-08-13

### Added

- Cross-platform CI on Ubuntu and Windows, Node 20 and 22
- `npm run check`
- Installer refuses to copy the kit into itself
- Shared i18n tests and a bootstrap end-to-end run

### Changed

- `$docs-drift` localizes through real string pairs, not regex replacements
- README rewritten around the maintainer job, not the installer trivia

## 0.2.0 — 2026-08-13

### Added

- `--lang en|zh` on `$oss-ready`, `$docs-drift`, and `$bootstrap-kit`
- Auto language from `LANG` / `LC_ALL`
- GitHub Action `lang` input
- Full Chinese README

## 0.1.9 — 2026-08-13

### Changed

- CI workflow is limited to `contents: read`

## 0.1.8 — 2026-08-13

### Changed

- CI and examples use `actions/checkout@v7` and `actions/setup-node@v7`

## 0.1.7 — 2026-08-13

### Added

- `codex-oss-kit` binary so the installer can run via `npx github:zuythu3-sudo/codex-oss-kit`
- Weekly scheduled CI and `workflow_dispatch`
- Dependabot updates for GitHub Actions
- Private vulnerability reporting

## 0.1.6 — 2026-08-13

### Added

- `$bootstrap-kit` installs maintainer skills into another checkout and drafts `AGENTS.md` without overwriting

## 0.1.5 — 2026-08-13

### Added

- GitHub Action writes oss-ready and docs-drift reports to the job summary
- Action still runs the second check when the first one fails

## 0.1.4 — 2026-08-13

### Fixed

- `$docs-drift`: repo-root Go targets, real pytest signals, bun runner, package-script shorthands
- `$oss-ready`: GitHub-canonical contributing/security/PR template paths and lowercase readme
- Security docs no longer send reporters to a missing advisory form
- README points `$skill-installer` at the public GitHub URL

## 0.1.3 — 2026-08-13

### Added

- Reusable GitHub Action (`action.yml`) for `$oss-ready` and `$docs-drift`
- Example workflow other repositories can copy

## 0.1.2 — 2026-08-13

### Changed

- `$docs-drift` now checks yarn/pnpm/bun scripts, Python files, pytest layout, Makefile targets, Cargo, Go, and local scripts

## 0.1.1 — 2026-08-13

### Changed

- `$oss-ready` now counts `SKILL.md` under `.agents/skills`, `skills`, and other nearby skill folders
- Non-recommended layouts are a warning, not a failure

## 0.1.0 — 2026-08-13

### Added

- `$oss-ready` local checker for maintainer-readiness files and git activity
- `$docs-drift` local checker for README npm/node commands
- `$issue-triage`, `$pr-first-pass`, and `$release-notes` draft-only skills
- CI workflow that dogfoods the two checkers
- Example workflow for the official Codex GitHub Action
