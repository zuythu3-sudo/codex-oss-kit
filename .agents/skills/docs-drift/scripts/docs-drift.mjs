#!/usr/bin/env node
/**
 * Check README commands against files and package manifests in this repository.
 *
 * Usage:
 *   node docs-drift.mjs [path] [--file docs/guide.md] [--require-checks] [--json] [--lang en|zh]
 *
 * Checks local npm/yarn/pnpm/bun scripts, relative interpreter files,
 * Makefile targets, Cargo/Go manifests, and local script paths.
 * Ignores clone, copy, and third-party install commands.
 */

import fs from "node:fs";
import path from "node:path";
import { examples, literalDirectory } from "./markdown.mjs";
import { parseCli, resolveLang, t } from "./i18n.mjs";

// Only the documentation checker takes a Markdown file argument.
function parseArgs(args) {
  const rest = [];
  let file;
  let invalid = false;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (file !== undefined && (arg === "--file" || arg.startsWith("--file="))) invalid = true;
    if (arg === "--file") {
      file = args[i + 1] && !args[i + 1].startsWith("-") ? args[++i] : "";
    } else if (arg.startsWith("--file=")) {
      file = arg.slice("--file=".length);
    } else {
      rest.push(arg);
    }
  }
  const parsed = parseCli(rest);
  invalid ||= parsed.positionals.length > 1 || parsed.positionals.some(p => p.startsWith("-")) ||
    [...parsed.flags].some(name => !["json", "require-checks", "help"].includes(name)) ||
    Object.keys(parsed.opts).some(name => name !== "lang") ||
    rest.some(arg => arg === "--checks" || arg === "--min-score") ||
    (rest.some(arg => arg === "--lang" || arg.startsWith("--lang=")) && !parsed.opts.lang);
  return { ...parsed, file, invalid };
}

const { flags, opts, positionals, file: inputFile, invalid } = parseArgs(process.argv.slice(2));
const jsonMode = flags.has("json");
const lang = resolveLang(opts.lang);
const rootArg = positionals[0] ?? ".";
const root = path.resolve(rootArg);

/** Package-manager verbs that are not package.json scripts. */
const PACKAGE_MANAGER_RESERVED = new Set([
  "add", "audit", "bin", "cache", "ci", "config", "create", "dedupe", "dlx",
  "exec", "explain", "fund", "global", "help", "i", "import", "info", "init",
  "install", "link", "list", "login", "logout", "ls", "outdated", "owner", "pack", "patch",
  "pkg", "plugin", "pm", "prune", "publish", "rebuild", "remove", "rm", "run",
  "search", "set", "test", "unlink", "unplugin", "up", "update", "upgrade",
  "version", "why", "workspace", "workspaces", "x",
]);

// Resolve relative to this example's directory, always inside the checkout.
// Skip links rather than reading through them into a different project.
function projectAt(directory) {
  function resolveLocal(relative) {
    if (!relative || /^(?:[\\/]|[a-z]+:|~[\\/])/i.test(relative)) return null;
    const resolved = path.resolve(directory, relative.replace(/\\/g, "/"));
    const rel = path.relative(root, resolved);
    if (rel === ".." || rel.startsWith(".." + path.sep) || path.isAbsolute(rel)) return null;
    let current = root;
    for (const segment of rel.split(path.sep)) {
      current = path.join(current, segment);
      try {
        if (fs.lstatSync(current, { throwIfNoEntry: false })?.isSymbolicLink()) return null;
      } catch {
        return null;
      }
    }
    return resolved;
  }

  function existsHere(relative) {
    const file = resolveLocal(relative);
    return Boolean(file && fs.existsSync(file));
  }

  function readIfFile(relative) {
    const file = resolveLocal(relative);
    try {
      return file && fs.statSync(file, { throwIfNoEntry: false })?.isFile()
        ? fs.readFileSync(file, "utf8") : null;
    } catch {
      return null;
    }
  }

  function listNames(relative) {
    const dir = resolveLocal(relative);
    try {
      return dir ? fs.readdirSync(dir) : [];
    } catch {
      return [];
    }
  }

  let scripts = {};
  try {
    const pkg = JSON.parse(readIfFile("package.json") ?? "{}");
    if (pkg?.scripts && typeof pkg.scripts === "object" && !Array.isArray(pkg.scripts)) scripts = pkg.scripts;
  } catch {
    // Malformed manifests have no verifiable scripts.
  }
  const targets = new Set();
  for (const name of ["Makefile", "makefile", "GNUmakefile"]) {
    const text = readIfFile(name);
    if (!text) continue;
    for (const line of text.split(/\r?\n/)) {
      const match = line.match(/^([A-Za-z0-9][A-Za-z0-9._-]*):/);
      if (match) targets.add(match[1]);
    }
  }
  return { resolveLocal, existsHere, readIfFile, listNames, scripts, targets };
}

function readDocument(project) {
  const names = inputFile === undefined
    ? ["README.md", "README.MD", "Readme.md", "readme.md"] : [inputFile];
  for (const name of names) {
    if (!/\.(?:md|markdown)$/i.test(name)) continue;
    const text = project.readIfFile(name);
    if (text !== null) return { name, text };
  }
  return null;
}

function hasPythonTests({ existsHere, readIfFile, listNames }) {
  if (
    existsHere("pytest.ini") ||
    existsHere("conftest.py") ||
    existsHere("tests/conftest.py") ||
    existsHere("test/conftest.py") ||
    existsHere("tox.ini")
  ) {
    return true;
  }
  const pyproject = readIfFile("pyproject.toml");
  if (pyproject && /\[tool\.pytest\b/.test(pyproject)) return true;
  const setupCfg = readIfFile("setup.cfg");
  if (setupCfg && /\[(?:tool:)?pytest\]/.test(setupCfg)) return true;
  const names = [...listNames("tests"), ...listNames("test"), ...listNames(".")];
  return names.some(
    (name) =>
      (name.startsWith("test_") && name.endsWith(".py")) || name.endsWith("_test.py"),
  );
}

/**
 * @param {string} command
 */
function firstToken(command) {
  const match = command.match(/^("([^"]+)"|'([^']+)'|(\S+))/);
  return match ? match[2] || match[3] || match[4] : "";
}

function pair(en, zh) {
  return { en, zh };
}

function existsText(name) {
  return pair(`${name} exists`, `${name} 存在`);
}

function missingText(name) {
  return pair(`${name} does not exist`, `${name} 不存在`);
}

function hasScript(scripts, name) {
  return Object.hasOwn(scripts, name) && typeof scripts[name] === "string" && !!scripts[name].trim();
}

function scriptCheck(name, scripts) {
  return hasScript(scripts, name)
    ? { kind: "pkg-run", ok: true, text: pair(`package.json scripts.${name} exists`, `package.json 中存在 scripts.${name}`) }
    : { kind: "pkg-run", ok: false, text: pair(`package.json has no scripts.${name}`, `package.json 没有 scripts.${name}`) };
}

function ignored(en, zh) {
  return { kind: "ignored", ok: true, text: pair(en, zh) };
}

function selectsPackage(command) {
  // Arguments after a standalone -- belong to the script.
  const [invocation] = command.split(/\s--(?=\s|$)/, 1);
  return /\s(?:--(?:workspace|workspaces|prefix|cwd|dir|filter|recursive|global)|-[wCrg])(?:=|\s|$)|\s-[wC]\S/.test(invocation);
}

function inspect(command, project) {
  const { scripts, targets, existsHere, resolveLocal } = project;
  if (/^(?:npm(?:\.cmd)?|yarn|pnpm|bun)\s/.test(command) && selectsPackage(command)) {
    return ignored("package selector, skipped", "指定了其他包或作用域，已跳过");
  }
  const npmRun = command.match(/^(?:npm(?:\.cmd)?|yarn|pnpm|bun)\s+run\s+(?:--silent\s+)?(?:"([^"]+)"|'([^']+)'|([A-Za-z0-9:_.-]+))(?=\s|[;&|]|$)/);
  if (npmRun) {
    const name = npmRun[1] ?? npmRun[2] ?? npmRun[3];
    if (!/^-|[$\x60\\]/.test(name)) return scriptCheck(name, scripts);
  }

  if (command === "bun test" || command.startsWith("bun test ")) {
    const bunProject =
      existsHere("package.json") || existsHere("bun.lockb") || existsHere("bun.lock");
    return bunProject
      ? { kind: "bun-test", ok: true, text: pair("bun test does not require scripts.test", "bun test 不需要 scripts.test") }
      : { kind: "bun-test", ok: false, text: pair("no package.json, bun.lock, or bun.lockb", "没有 package.json、bun.lock 或 bun.lockb") };
  }

  if (/^(?:npm(?:\.cmd)?|yarn|pnpm)\s+test(?=\s|[;&|]|$)/.test(command)) {
    return { ...scriptCheck("test", scripts), kind: "pkg-test" };
  }

  const npmTokens = command.split(/\s+/);
  const npmBin = npmTokens[0] === "npm" || npmTokens[0] === "npm.cmd";
  const life = npmBin ? npmTokens[1] : "";
  if (life === "start" || life === "stop" || life === "restart") {
    if (life === "restart") {
      return hasScript(scripts, "restart") || hasScript(scripts, "start")
        ? { kind: "pkg-run", ok: true, text: pair("package.json scripts.restart or scripts.start exists", "package.json 中存在 scripts.restart 或 scripts.start") }
        : { kind: "pkg-run", ok: false, text: pair("package.json has no scripts.restart or scripts.start", "package.json 没有 scripts.restart 或 scripts.start") };
    }
    return scriptCheck(life, scripts);
  }

  if (/^(?:npm(?:\.cmd)?|yarn|pnpm|bun)\s+(?:ci|install|i)(?=\s|[;&|]|$)/.test(command)) {
    return ignored("dependency installation, skipped", "安装依赖，已跳过");
  }

  const pkgShorthand = command.match(/^(?:yarn|pnpm|bun)\s+([A-Za-z0-9:_.-]+)(?=\s|[;&|]|$)/);
  if (pkgShorthand) {
    const name = pkgShorthand[1];
    if (!name.startsWith("-") && !PACKAGE_MANAGER_RESERVED.has(name)) {
      return scriptCheck(name, scripts);
    }
  }

  const pipReq = command.match(/^(?:pip(?:3)?|uv\s+pip)\s+install\s+-r\s+(.+)/);
  if (pipReq) {
    const file = firstToken(pipReq[1]);
    if (!resolveLocal(file)) return ignored("non-local requirements, skipped", "非本地依赖文件，已跳过");
    return existsHere(file)
      ? { kind: "pip-requirements", ok: true, text: existsText(file) }
      : { kind: "pip-requirements", ok: false, text: missingText(file) };
  }

  const nodeFile = command.match(
    /^(?:node|nodejs)\s+(?:"([^"]+\.[cm]?[jt]s)"|'([^']+\.[cm]?[jt]s)'|([^\s'";&|]+\.[cm]?[jt]s))(?=\s|[;&|]|$)/,
  );
  if (nodeFile) {
    const relative = nodeFile[1] || nodeFile[2] || nodeFile[3];
    if (!resolveLocal(relative)) {
      return ignored("non-local node target, skipped", "非本地 node 目标，已跳过");
    }
    return existsHere(relative)
      ? { kind: "node-file", ok: true, text: existsText(relative) }
      : { kind: "node-file", ok: false, text: missingText(relative) };
  }

  const pyFile = command.match(
    /^(?:python3?|py(?:\s+-3)?)\s+(?:"([^"]+\.py)"|'([^']+\.py)'|([^\s'";&|]+\.py))(?=\s|[;&|]|$)/,
  );
  if (pyFile) {
    const relative = pyFile[1] || pyFile[2] || pyFile[3];
    if (!resolveLocal(relative)) {
      return ignored("non-local python target, skipped", "非本地 python 目标，已跳过");
    }
    return existsHere(relative)
      ? { kind: "python-file", ok: true, text: existsText(relative) }
      : { kind: "python-file", ok: false, text: missingText(relative) };
  }

  if (/^(?:python3?|py(?:\s+-3)?)\s+-m\s+pytest\b/.test(command) || /^pytest\b/.test(command)) {
    return hasPythonTests(project)
      ? { kind: "pytest", ok: true, text: pair("python test layout exists", "已找到 Python 测试布局") }
      : { kind: "pytest", ok: false, text: pair("no pytest.ini, conftest.py, pytest config, or Python test files", "没有 pytest.ini、conftest.py、pytest 配置或 Python 测试文件") };
  }

  const makeTarget = command.match(/^make\s+([A-Za-z0-9][A-Za-z0-9._-]*)(?=\s|[;&|]|$)/);
  if (makeTarget) {
    const name = makeTarget[1];
    if (targets.size === 0) {
      return { kind: "make", ok: false, text: pair(`no Makefile, cannot run make ${name}`, `没有 Makefile，无法执行 make ${name}`) };
    }
    return targets.has(name)
      ? { kind: "make", ok: true, text: pair(`Makefile has target ${name}`, `Makefile 有目标 ${name}`) }
      : { kind: "make", ok: false, text: pair(`Makefile has no target ${name}`, `Makefile 没有目标 ${name}`) };
  }
  if (/^make\s*$/.test(command)) {
    return existsHere("Makefile") ||
      existsHere("makefile") ||
      existsHere("GNUmakefile")
      ? { kind: "make", ok: true, text: pair("Makefile exists", "已找到 Makefile") }
      : { kind: "make", ok: false, text: pair("no Makefile", "没有 Makefile") };
  }

  if (/^cargo\s+(?:test|build|run|check|clippy|fmt)\b/.test(command)) {
    return existsHere("Cargo.toml")
      ? { kind: "cargo", ok: true, text: pair("Cargo.toml exists", "已找到 Cargo.toml") }
      : { kind: "cargo", ok: false, text: pair("no Cargo.toml", "没有 Cargo.toml") };
  }

  const goRun = command.match(/^go\s+run\s+(\S+)/);
  if (goRun) {
    const target = goRun[1];
    if (target.startsWith(".")) {
      return existsHere(target)
        ? { kind: "go-run", ok: true, text: existsText(target) }
        : { kind: "go-run", ok: false, text: missingText(target) };
    }
    if (target.endsWith(".go")) {
      return existsHere(target)
        ? { kind: "go-run", ok: true, text: existsText(target) }
        : { kind: "go-run", ok: false, text: missingText(target) };
    }
  }
  if (/^go\s+(?:test|build|vet|mod)\b/.test(command)) {
    return existsHere("go.mod")
      ? { kind: "go", ok: true, text: pair("go.mod exists", "已找到 go.mod") }
      : { kind: "go", ok: false, text: pair("no go.mod", "没有 go.mod") };
  }

  const script = command.match(
    /^(?:bash|sh|zsh|pwsh|powershell)\s+(?:"([^"]+)"|'([^']+)'|(\.[/\w\\.-]+|\w[\w./\\-]*\.(?:sh|ps1|bash)))(?=\s|[;&|]|$)/,
  );
  if (script) {
    const relative = script[1] || script[2] || script[3];
    if (!resolveLocal(relative)) return ignored("non-local shell target, skipped", "非本地脚本，已跳过");
    return existsHere(relative)
      ? { kind: "shell-script", ok: true, text: existsText(relative) }
      : { kind: "shell-script", ok: false, text: missingText(relative) };
  }

  const token = firstToken(command);
  if (token.startsWith("./") || token.startsWith(".\\")) {
    if (!resolveLocal(token)) return ignored("non-local command, skipped", "非本地命令，已跳过");
    return existsHere(token)
      ? { kind: "local-bin", ok: true, text: existsText(token) }
      : { kind: "local-bin", ok: false, text: missingText(token) };
  }

  return { kind: "ignored", ok: true, text: pair("not a local script or project command", "不是本地脚本或项目命令") };
}

function checkDocument(markdown, initial) {
  const projects = new Map([[root, initial]]);
  const findings = [];
  const unknown = {
    kind: "ignored", ok: true,
    text: pair("unknown working directory, skipped", "工作目录不确定，已跳过"),
  };
  for (const block of examples(markdown)) {
    let dir = root;
    for (const { command, line } of block) {
      const cwd = dir ? path.relative(root, dir).split(path.sep).join("/") || "." : null;
      let result = unknown;
      if (dir) {
        if (!projects.has(dir)) projects.set(dir, projectAt(dir));
        const project = projects.get(dir);
        if (/^git\s+clone\s+/.test(command)) {
          // A cloned tree might be unrelated and is not a subdirectory of
          // this checkout. Skip its commands until the next fence.
          dir = null;
          result = inspect(command, project);
        } else if (/^cd(?:\s|$)/.test(command)) {
          const name = literalDirectory(command);
          const next = project.resolveLocal(name);
          dir = null;
          if (next) {
            const ok = fs.statSync(next, { throwIfNoEntry: false })?.isDirectory() ?? false;
            if (ok) dir = next;
            result = {
              kind: "directory", ok,
              text: ok ? existsText(name) : pair(`no directory ${name}`, `找不到目录 ${name}`),
            };
          }
        } else {
          result = inspect(command, project);
        }
      }
      findings.push({ line, cwd, command, ...result, detail: result.text.en });
    }
  }
  return findings;
}

function main() {
  const usage = "docs-drift [path] [--file guide.md] [--require-checks] [--json] [--lang en|zh]";
  if (invalid || flags.has("help")) {
    if (!invalid) {
      console.log(usage);
      return;
    }
    const error = t(lang, pair("Invalid arguments. Use ", "参数有误，请使用 ")) + usage;
    if (jsonMode) console.log(JSON.stringify({ ok: false, error, lang }));
    else console.error(error);
    process.exitCode = 1;
    return;
  }
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
    const message = t(lang, { en: `Not a directory: ${root}`, zh: `不是目录：${root}` });
    if (jsonMode) process.stdout.write(`${JSON.stringify({ ok: false, error: message, lang }, null, 2)}\n`);
    else process.stderr.write(`${message}\n`);
    process.exit(1);
  }

  const initial = projectAt(root);
  const readme = readDocument(initial);
  if (!readme) {
    const error = inputFile === undefined
      ? t(lang, { en: "missing README.md", zh: "缺少 README.md" })
      : t(lang, { en: "Expected a readable Markdown file inside the repository", zh: "请指定仓库内可读的 Markdown 文件" });
    const report = { ok: false, root, lang, error, findings: [] };
    if (jsonMode) process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    else process.stdout.write(`docs-drift: ${error}\n`);
    process.exit(1);
  }

  const findings = checkDocument(readme.text, initial);
  const checked = findings.filter((item) => item.kind !== "ignored");
  const failed = checked.filter((item) => !item.ok);
  // A valid directory by itself says nothing about commands in that directory.
  const projectCommands = checked.filter(item => item.kind !== "directory").length;
  const empty = projectCommands === 0 && failed.length === 0;
  const required = flags.has("require-checks");
  const ok = failed.length === 0 && !(required && empty);
  const emptyMessage = pair(
    "No project commands checked. Add a supported fenced command or select a guide with --file.",
    "没有检查到项目命令。请在代码块内添加支持的命令，或用 --file 指定其他文档。",
  );

  const report = {
    ok,
    root,
    lang,
    readme: readme.name,
    ...(required && empty ? { error: emptyMessage.en } : {}),
    summary: {
      commands: findings.length,
      checked: checked.length,
      projectCommands,
      ignored: findings.length - checked.length,
      fail: failed.length,
    },
    findings: findings.map(({ text, ...item }) => item),
  };

  if (jsonMode) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } else {
    process.stdout.write(`codex-oss-kit docs-drift\n`);
    process.stdout.write(`readme: ${readme.name}\n\n`);
    if (empty) {
      process.stdout.write((required ? "[--require-checks] " : "") + t(lang, emptyMessage) + "\n");
    }
    for (const item of findings) {
      if (item.kind === "ignored") continue;
      const mark = item.ok ? (lang === "zh" ? "通过" : "PASS") : lang === "zh" ? "失败" : "FAIL";
      const where = item.cwd === "." ? "" : ` [${item.cwd}]`;
      process.stdout.write(`[${mark}] ${readme.name}:${item.line}${where} ${item.command} — ${t(lang, item.text)}\n`);
    }
    process.stdout.write(
      lang === "zh"
        ? `\n已检查 ${checked.length} 条，失败 ${failed.length} 条，忽略 ${findings.length - checked.length} 条\n`
        : `\n${checked.length} checked, ${failed.length} failing, ${findings.length - checked.length} ignored\n`,
    );
  }

  process.exitCode = ok ? 0 : 1;
}

main();
