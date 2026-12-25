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
  return parts.join("/") || ".";
}

function* examples(markdown) {
  let fence;
  // Consume non-shell fences too. Their closing delimiter cannot start a shell block.
  for (const [index, raw] of markdown.split(/\r?\n/).entries()) {
    const line = raw.trim();
    if (!fence) {
      const open = line.match(/^(```+|~~~+)\s*([^\s`~]*)/);
      if (open) {
        fence = { marker: open[1], active: shell.has(open[2].toLowerCase()), commands: [] };
      }
    } else if (line.startsWith(fence.marker) && /^(`+|~+)$/.test(line)) {
      if (fence.active) yield fence.commands;
      fence = null;
    } else if (fence.active && line && !line.startsWith("#")) {
      const command = line.replace(/^(?:\$|PS>)\s+/, "");
      const prefix = command.match(/^(cd\s+(?:--\s+)?(?:"[^"]+"|'[^']+'|[^\s&|;]+))\s*&&\s*(.+)$/);
      for (const part of prefix ? [prefix[1], prefix[2]] : [command]) {
        fence.commands.push({ line: index + 1, command: part });
      }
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
  const packages = new Map([[".", readScripts(manifestText, "root")]]);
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
      const pkg = packages.get(cwd);
      const fallback = /^npm(?:\.cmd)?\s+restart(?:\s|$)/.test(command) && pkg?.scripts.has("start");
      const status = !pkg ? "skip" : pkg.scripts.has(script) || fallback ? "pass" : "fail";
      findings.push({ line, cwd: cwd ?? "?", command, script, status, available: pkg?.available ?? [] });
    }
  }
  return findings;
}
