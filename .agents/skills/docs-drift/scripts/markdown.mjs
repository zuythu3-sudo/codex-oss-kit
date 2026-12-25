// Consume every fence, including other languages, so a closing fence can
// never start a shell example. Each example gets an independent directory.
const shell = new Set(["", "bash", "sh", "shell", "zsh", "powershell", "pwsh", "console", "text"]);

export function* examples(markdown) {
  let fence;
  const lines = markdown.split(/\r?\n/);
  for (const [index, raw] of lines.entries()) {
    const line = raw.trim();
    if (!fence) {
      const open = line.match(/^(```+|~~~+)\s*([^\s`~]*)/);
      if (!open) continue;
      fence = { marker: open[1], active: shell.has(open[2].toLowerCase()), commands: [] };
    } else if (line.startsWith(fence.marker) && /^(`+|~+)$/.test(line)) {
      if (fence.active) yield fence.commands;
      fence = null;
    } else if (fence.active && line && !line.startsWith("#")) {
      const command = line.replace(/^(?:\$|PS>)\s+/, "");
      // Only split a simple cd prefix. Quotes and complex shell expressions
      // in other commands must not create new commands.
      const prefix = command.match(/^(cd\s+(?:"[^"]+"|'[^']+'|[^\s&|;]+))\s*&&\s*(.+)$/);
      for (const part of prefix ? [prefix[1], prefix[2]] : [command]) {
        fence.commands.push({ command: part, line: index + 1 });
      }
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
