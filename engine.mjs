/*
 * Browser subset of docs-drift, adapted from codex-oss-kit v0.5.0
 * https://github.com/zuythu3-sudo/codex-oss-kit/tree/v0.5.0/.agents/skills/docs-drift
 *
 * MIT License
 * Copyright (c) 2026 codex-oss-kit contributors
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */

const shell = new Set(["", "bash", "sh", "shell", "zsh", "powershell", "pwsh", "console", "text"]);
const reserved = new Set([
  "add", "audit", "bin", "cache", "ci", "config", "create", "dedupe", "dlx",
  "exec", "explain", "fund", "global", "help", "i", "import", "info", "init",
  "install", "link", "list", "login", "logout", "ls", "outdated", "owner", "pack",
  "patch", "pkg", "plugin", "pm", "prune", "publish", "rebuild", "remove", "rm",
  "run", "search", "set", "test", "unlink", "unplugin", "up", "update", "upgrade",
  "version", "why", "workspace", "workspaces", "x",
]);

function object(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function readScripts(text, field) {
  let manifest;
  try {
    manifest = JSON.parse(text);
  } catch {
    throw new Error(field);
  }
  if (!object(manifest) || ("scripts" in manifest && !object(manifest.scripts))) {
    throw new Error(field);
  }
  const names = Object.entries(manifest.scripts ?? {})
    .filter(([, body]) => typeof body === "string" && body.trim())
    .map(([name]) => name);
  return { available: names, scripts: new Set(names) };
}

// No filesystem access. A path outside the virtual root stays unknown.
function resolve(cwd, path) {
  if (!cwd || !path || /^(?:[\\/~]|-|[a-z]+:)|[$`*?{}<>|;&%\x00-\x1f]/i.test(path)) return null;
  const parts = cwd === "." ? [] : cwd.split("/");
  for (const segment of path.split(/[\\/]/)) {
    if (!segment || segment === ".") continue;
    if (segment === "..") {
      if (!parts.length) return null;
      parts.pop();
    } else {
      parts.push(segment);
    }
  }
  const dir = parts.join("/") || ".";
  return dir.length <= 512 ? dir : null;
}

function* examples(markdown) {
  // Keep this small scanner identical in the CLI and the browser playground.
  // Only unquoted && connects simple commands. Other shell control operators
  // make the rest of that expression opaque, including command substitutions.
  function commands(lines, powershell) {
    const result = [];
    const parts = [];
    const escape = powershell ? "`" : "\\";
    let start, quote = "", depth = 0, opaque = false, heredoc;
    function append(text, line) {
      if (!parts.length && !text.trim()) return;
      if (!parts.length) start = line;
      parts.push(text);
    }
    function finish() {
      if (parts.length) result.push({ command: parts.join("").trim(), line: start });
      parts.length = 0;
      opaque = false;
    }

    for (const { raw, line } of lines) {
      if (heredoc) {
        const body = heredoc.stripTabs ? raw.replace(/^\t+/, "") : raw;
        if (body === heredoc.end) heredoc = undefined;
        else if (!heredoc.quoted && body.endsWith("\\")) return result;
        continue;
      }
      const text = parts.length ? raw : raw.trimStart().replace(/^(?:\$|PS>)\s+/, "");
      let from = 0, end = text.length, continued = false;
      for (let i = 0; i < text.length; i++) {
        const c = text[i], next = text[i + 1];
        if (c === escape && quote !== "'") {
          if (!next) {
            end = i;
            continued = true;
          }
          i++;
          continue;
        }
        if (quote) {
          if (c === quote) quote = "";
          else if (quote === '"' && (c === "`" || (c === "$" && next === "("))) opaque = true;
          continue;
        }
        if (c === "'" || c === '"' || c === "`") {
          quote = c;
          if (c === "`") opaque = true;
        } else if (c === "#" && (i === from || /\s/.test(text[i - 1]))) {
          end = i;
          break;
        } else if (!powershell && c === "<" && next === "<") {
          if (text[i + 2] === "<") {
            // A Bash here-string supplies its input on this line.
            i += 2;
            continue;
          }
          // Resume only after a simple, exact delimiter. For complex forms
          // stop at this fence rather than reading body text as commands.
          const marker = text.slice(i).match(/^<<(-?)[ \t]*(["']?)([\w.-]+)\2(?:[ \t]+#.*)?[ \t]*$/);
          if (!marker || opaque || depth) return result;
          heredoc = { stripTabs: !!marker[1], quoted: !!marker[2], end: marker[3] };
          break;
        } else if (c === "(" || c === "{") {
          depth++;
          opaque = true;
        } else if (c === ")" || c === "}") {
          depth = Math.max(0, depth - 1);
          opaque = true;
        } else if (!opaque && c === "&" && next === "&") {
          append(text.slice(from, i), line);
          finish();
          from = i + 2;
          i++;
        } else if (c === ";" || c === "|" || c === "&") {
          opaque = true;
        }
      }
      append(text.slice(from, end), line);
      if (continued) continue;
      if (quote || depth) append("\n", line);
      else finish();
    }
    return result;
  }

  let fence;
  for (const [index, raw] of markdown.split(/\r?\n/).entries()) {
    const line = raw.trim();
    if (!fence) {
      const open = line.match(/^(```+|~~~+)\s*([^\s`~]*)/);
      if (open) fence = { marker: open[1], lang: open[2].toLowerCase(), lines: [] };
    } else if (line.startsWith(fence.marker) && /^(`+|~+)$/.test(line)) {
      if (shell.has(fence.lang)) {
        yield commands(fence.lines, fence.lang === "powershell" || fence.lang === "pwsh");
      }
      fence = null;
    } else if (shell.has(fence.lang)) {
      fence.lines.push({ raw, line: index + 1 });
    }
  }
}

function scriptName(command) {
  const match = command.match(/^(npm(?:\.cmd)?|yarn|pnpm|bun)\s+(?:(run)\s+(?:--silent\s+)?)?(?:"([^"]+)"|'([^']+)'|([A-Za-z0-9:_.-]+))(?=\s|[;&|]|$)/);
  if (!match) return null;
  const [, manager, run, quoted, single, bare] = match;
  const name = quoted ?? single ?? bare;
  if (/^-|[$`]/.test(name)) return null;
  if (run) return name;
  if (name === "test") return manager === "bun" ? null : name;
  if (manager.startsWith("npm")) return /^(start|stop|restart)$/.test(name) ? name : null;
  return reserved.has(name) ? null : name;
}

/**
 * Inspect package scripts in fenced Markdown against one or two supplied manifests.
 * Unavailable directories produce skip results. All input stays in memory.
 */
export function check(markdown, manifestText, subText = "", subPath = "web") {
  const packages = new Map();
  if (manifestText.trim()) packages.set(".", readScripts(manifestText, "root"));
  if (subText.trim()) {
    const dir = resolve(".", subPath.trim());
    if (!dir || dir === ".") throw new Error("path");
    packages.set(dir, readScripts(subText, "child"));
  }

  const findings = [];
  for (const block of examples(markdown)) {
    let cwd = ".";
    for (const { line, command } of block) {
      if (/^git\s+clone\s+/.test(command)) {
        cwd = null;
        continue;
      }
      if (/^cd(?:\s|$)/.test(command)) {
        const arg = command.replace(/^cd(?:\s+--)?\s*/, "").replace(/\s+#.*$/, "").trim();
        const path = arg.match(/^(?:"([^"]+)"|'([^']+)'|([^\s'"]+))$/);
        cwd = resolve(cwd, path && (path[1] ?? path[2] ?? path[3]));
        continue;
      }
      const script = scriptName(command);
      if (!script) continue;
      const [invocation] = command.split(/\s--(?=\s|$)/, 1);
      if (/\s(?:--(?:workspace|workspaces|prefix|cwd|dir|filter|recursive|global)|-[wCrg])(?:=|\s|$)|\s-[wC]\S/.test(invocation)) {
        findings.push({ line, cwd: "?", command, script, status: "skip", available: [], reason: "scope" });
        continue;
      }
      const pkg = packages.get(cwd);
      const fallback = /^npm(?:\.cmd)?\s+restart(?:\s|$)/.test(command) && pkg?.scripts.has("start");
      const status = !pkg ? "skip" : pkg.scripts.has(script) || fallback ? "pass" : "fail";
      findings.push({ line, cwd: cwd ?? "?", command, script, status, available: pkg?.available ?? [] });
    }
  }
  return findings;
}
