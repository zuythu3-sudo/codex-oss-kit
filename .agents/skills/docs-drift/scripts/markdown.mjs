// Consume every fence, including other languages, so a closing fence can
// never start a shell example. Each example gets an independent directory.
const shell = new Set(["", "bash", "sh", "shell", "zsh", "powershell", "pwsh", "console", "text"]);

export function* examples(markdown) {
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

// No shell expansion. Unknown directories invalidate the rest of the example.
export function literalDirectory(command) {
  const arg = command.replace(/^cd(?:\s+--)?\s*/, "").replace(/\s+#.*$/, "").trim();
  const match = arg.match(/^(?:"([^"]+)"|'([^']+)'|([^\s'"]+))$/);
  if (!match) return null;
  const value = match[1] ?? match[2] ?? match[3];
  if (/[$`*?{}<>|;&%]/.test(value) || /^(?:-|~.*)$/.test(value)) return null;
  return value;
}
