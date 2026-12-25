# A missing npm script in a database guide

A contributor following [line 260 of the Youtarr guide](https://github.com/zuythu3-sudo/Youtarr/blob/e4df4f79427d1a1c3aa03f135efb8b1781ec47fa/docs/DATABASE.md#L260) would run `npm run db:create-migration`. The [original manifest](https://github.com/zuythu3-sudo/Youtarr/blob/e4df4f79427d1a1c3aa03f135efb8b1781ec47fa/package.json) had no such script. [The patch](https://github.com/zuythu3-sudo/Youtarr/commit/6cf1ab089efe277b343d478707e1785d44c21ffb) added it.

[The original pull request](https://github.com/DialmasterOrg/Youtarr/pull/1130) credits the separate [readme-command-check](https://github.com/zuythu3-sudo/readme-command-check) tool. This replay uses the author's fork to test whether `docs-drift` can also diagnose the problem. It makes no claim about upstream adoption.

## What we checked

We compared the same document and five referenced shell files against two versions of `package.json`. These are static checks. We did not run the migration or any commands from the guide.

| Fork revision | Checked | Failed | Ignored | Exit |
| --- | ---: | ---: | ---: | ---: |
| [Before the patch](https://github.com/zuythu3-sudo/Youtarr/tree/e4df4f79427d1a1c3aa03f135efb8b1781ec47fa) | 8 | 1 | 25 | 1 |
| [After the patch](https://github.com/zuythu3-sudo/Youtarr/tree/6cf1ab089efe277b343d478707e1785d44c21ffb) | 8 | 0 | 25 | 0 |

The eight checks cover seven shell script references and one npm script. The other 25 lines include commands outside the checker's scope. Here is the line that changed in the report.

```text
[FAIL] docs/DATABASE.md:260 npm run db:create-migration -- --name my-migration-name — package.json has no scripts.db:create-migration
[PASS] docs/DATABASE.md:260 npm run db:create-migration -- --name my-migration-name — package.json scripts.db:create-migration exists
```

## What changed in the checker

The old parser could mistake the end of a YAML block for the start of a shell example. That made it skip Bash instructions later in the document. The new parser follows both ends of each fenced block, including languages it ignores. `--file` lets the same check run on a guide outside the main README. All paths start at the repository root, even when the document is under `docs/`.

## Reproduce locally

For a small offline case, run `npm run demo` from the kit checkout. The [paired examples](../docs-drift/) use a different script name and a subdirectory to demonstrate how a valid root command can fail in a child package. The [regression tests](../../tests/docs-drift.test.mjs) also cover the migration script with and without a manifest entry.

To check the historical case in your own authorized checkouts, substitute their paths below. Run each command separately from the kit checkout. The first is expected to return 1.

```sh
node .agents/skills/docs-drift/scripts/docs-drift.mjs ../before --file docs/DATABASE.md --lang en
node .agents/skills/docs-drift/scripts/docs-drift.mjs ../after --file docs/DATABASE.md --lang en
```

A passing result means that the referenced scripts exist. Argument handling, database connectivity and runtime behavior still need separate testing.
