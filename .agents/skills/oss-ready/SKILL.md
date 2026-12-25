---
name: oss-ready
description: Score a public repository 0-100 for open-source maintainer readiness (license, README, SECURITY, AGENTS.md, issue templates, Codex skills, CI workflow, recent git activity), with a concrete fix per missed check. Use when the user asks if a repo is ready to publish, missing hygiene files, or needs an OSS checklist.
---

# oss-ready

Run a local, read-only audit of maintainer-readiness signals.

## When to use

- Before tagging a release
- Before sharing the repository publicly
- When the user asks "is this repo ready?" or "what files are we missing?"

## Do not use

- To invent usage numbers
- To scan a repository you do not own or lack permission to review
- As a substitute for a security review

## Steps

1. Confirm the target path. Default is the current repository root.
2. Run the checker with Node.js 18 or later. If installed separately, locate `scripts/oss-ready.mjs` relative to this SKILL.md and use its absolute path in place of the example path. Keep the target repository as the working directory.

```bash
node .agents/skills/oss-ready/scripts/oss-ready.mjs .
node .agents/skills/oss-ready/scripts/oss-ready.mjs . --lang zh
```

JSON output (always English fields):

```bash
node .agents/skills/oss-ready/scripts/oss-ready.mjs . --json
```

3. Report the score and grade, then every failing check, then warnings. Each missed check already prints a fix and its point value; use those.
4. Propose the smallest file-level fixes. Do not create filler files with no real policy.
5. Re-run the checker after edits.

## Output format

```markdown
# OSS readiness

- Score: NN/100 (grade)
- Verdict: ready | not ready
- Failures: ...
- Warnings: ...
- Next edits: ...
```

Failing checks mean the repository is not ready. Warnings are allowed, but say what they cost.

## Rules

- Quote the checker output. Do not paraphrase away a failure.
- If git history is a single dump, say so. That is a real maintainer signal.
- Never claim the repository is ready while any `fail` check remains.
- A `SKILL.md` under `.agents/skills/<name>/` or `skills/<name>/` is a recommended layout. Other `SKILL.md` files still count, but report the layout warning.
