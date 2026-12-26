// Both paths use the same revision and input options. No command text from
// a document or manifest is ever inserted into a workflow or shell command.
const revision = "ee5b19f4d609d51c059b96a6c17929c460f8e7b4";
const checkout = "3d3c42e5aac5ba805825da76410c181273ba90b1";

export function setup(guide, { all = false, strict = true, zh = false, local = false } = {}) {
  const safe = typeof guide === "string" && /^[a-z0-9_][a-z0-9_.-]{0,100}\.(?:md|markdown)$/i.test(guide);
  const file = safe ? guide : "README.md";
  const language = zh ? "zh" : "en";
  const reviewPath = !all && (local || !safe);
  const command = [
    "npx --yes --package=github:zuythu3-sudo/codex-oss-kit#" + revision,
    "docs-drift .", strict ? "--require-checks" : "",
    all ? "--guides" : "--file " + file, "--lang " + language,
  ].filter(Boolean).join(" ");
  const yaml = [
    "name: Check " + (all ? "project guides" : file + " commands"),
    "on: [pull_request, workflow_dispatch]",
    "permissions:",
    "  contents: read",
    "jobs:",
    "  docs:",
    "    runs-on: ubuntu-latest",
    "    steps:",
    "      - uses: actions/checkout@" + checkout + " # v7",
    "        with:",
    "          persist-credentials: false",
    "      - uses: zuythu3-sudo/codex-oss-kit@" + revision,
    "        with:",
    "          checks: docs-drift",
    ...(reviewPath ? ["          # " + (zh ? "请填写相对于仓库根目录的 Markdown 文档路径。" : "Check the guide path relative to your repository root.")] : []),
    all ? "          docs-guides: 'true'" : "          docs-file: " + file,
    "          lang: " + language,
    "          require-checks: '" + Boolean(strict) + "'",
    "",
  ].join("\n");
  return { command, yaml, reviewPath };
}
