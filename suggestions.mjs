// Only edit one token of a simple, literal invocation. The engine supplies
// the working directory's script names. No script bodies are read or run.
const prefix = /^[ \t]*(?:(?:\$|PS>)[ \t]+)?(?:cd[ \t]+(?:--[ \t]+)?(?:\.\/)?[\w.-]+(?:\/[\w.-]+)*\/?[ \t]*&&[ \t]*)?/;
const invocation = /^((?:npm(?:\.cmd)?|pnpm|yarn|bun)[ \t]+run[ \t]+(?:--silent[ \t]+)?)(["']?)([\w:.-]+)\2(?=[ \t]|$)/;
const literal = /^[a-z][a-z0-9]*(?:[:._-][a-z0-9]+)*$/i;
const sensitive = /deploy|publish|release|prod|push|upload|install|migrat|reset|drop|delet|destroy|clean|purge|wipe|remove|prune|secret|token|auth|login|password|credential|key|sudo|exec|constructor|prototype|(?:^|[:._-])(?:rm|db|env|ci|ssh|git|sign|pre|post)(?:[:._-]|$)/i;

// One insertion, deletion, substitution or adjacent transposition.
// Both names have a fixed length bound. No distance matrix is needed.
function oneEdit(a, b) {
  if (a.length > b.length) return oneEdit(b, a);
  if (b.length - a.length > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length < b.length) return a.slice(i) === b.slice(i + 1);
  return a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
}

function closest(script, available) {
  if (script.length < 3 || script.length > 64 || !literal.test(script) || sensitive.test(script)) return null;
  if (!Array.isArray(available) || available.length > 256) return null;
  let candidate;
  for (const name of available) {
    if (typeof name !== "string" || name === script) return null;
    if (name.length > 64 || !oneEdit(script, name)) continue;
    if (candidate) return null;
    candidate = name;
  }
  if (!candidate && script === "build" && available.includes("bundle")) candidate = "bundle";
  if (!candidate || candidate.length < 3 || !literal.test(candidate) || sensitive.test(candidate)) return null;
  return candidate;
}

export function suggest(line, row) {
  if (typeof line !== "string" || line.length > 1024 || row?.status !== "fail") return null;
  if (/[\x00-\x08\x0a-\x1f\x7f\u2028-\u202e\u2066-\u2069]/.test(line)) return null;
  const start = line.match(prefix)[0].length;
  const command = row.command;
  if (typeof command !== "string" || !line.startsWith(command, start)) return null;
  const suffix = line.slice(start + command.length);
  if (suffix && !/^[ \t]+(?:#.*)?$/.test(suffix)) return null;
  const match = command.match(invocation);
  if (!match || match[3] !== row.script) return null;

  // The scanner leaves trailing comments out of row.command.
  const args = command.slice(match[0].length);
  if (/[^\w \t./:@=+,-]/.test(args)) return null;
  const name = closest(row.script, row.available);
  if (!name) return null;
  const offset = match[1].length + match[2].length;
  const corrected = command.slice(0, offset) + name + command.slice(offset + row.script.length);
  return {
    command: corrected,
    line: line.slice(0, start) + corrected + suffix,
  };
}
