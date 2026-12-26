import { check } from "./engine.mjs?v=2";

const MAX_BYTES = 200_000;
const RAW = "https://raw.githubusercontent.com";
const guides = new Set(["README.md", "AGENTS.md", "CONTRIBUTING.md"]);
const token = /(?:github_pat_|gh[oprsu]_|sk-(?:proj-|svcacct-)?[a-z0-9_-]{20,})/i;

// Validate the literal input before constructing a URL. URL parsers can silently
// normalize credentials, backslashes and dot segments.
function projectName(input) {
  if (typeof input !== "string") throw new Error("input");
  const value = input.trim();
  const url = value.match(/^https:\/\/github\.com\/([^/]+\/[^/]+)\/?$/i);
  const slug = (url ? url[1] : value).replace(/\.git$/i, "");
  if (!/^[a-z0-9](?:[a-z0-9]|-(?=[a-z0-9])){0,38}\/[a-z0-9_.-]{1,100}$/i.test(slug) ||
      /\/\.+$|\.git$/i.test(slug) || token.test(slug)) {
    throw new Error("input");
  }
  return slug;
}

function shareable(repo, guide) {
  if (!guides.has(guide)) return false;
  try {
    // Import accepts URLs and .git suffixes. Links carry only canonical slugs.
    return projectName(repo) === repo;
  } catch {
    return false;
  }
}

/** Keep repository details in the fragment, outside the request to Pages. */
export function projectLink(repo, guide, lang) {
  if ((lang !== "en" && lang !== "zh") || !shareable(repo, guide)) return null;
  const hash = new URLSearchParams({ repo, guide });
  return "https://zuythu3-sudo.github.io/codex-oss-kit/?lang=" + lang + "#" + hash;
}

/** Only prefill the form. Loading the guide requires a separate user action. */
export function readProjectLink(hash) {
  if (typeof hash !== "string" || hash.length > 512 ||
      !/^#(?:repo|guide)=[^&]+&(?:repo|guide)=[^&]+$/.test(hash)) return null;
  const params = new URLSearchParams(hash.slice(1));
  const repo = params.get("repo"), guide = params.get("guide");
  return shareable(repo, guide) ? { repo, guide } : null;
}

function childDirectory(readme) {
  // Only consider directories attached to an actual package script call. Never
  // request arbitrary URLs or filenames supplied by a Markdown document.
  for (const { cwd } of check(readme, "{}")) {
    if (cwd.length > 100 || token.test(cwd)) continue;
    if (cwd.split("/").every(s => /^[a-z0-9_][a-z0-9_. -]*$/i.test(s) && !/[ .]$/.test(s))) {
      return cwd;
    }
  }
  return "";
}

async function readFile(url, fetchImpl, signal) {
  try {
    signal?.throwIfAborted();
    const response = await fetchImpl(url, {
      method: "GET",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      redirect: "error",
      cache: "no-store",
      signal,
    });
    if (response.redirected || response.status !== 200) {
      await response.body?.cancel().catch(() => {});
      if (!response.redirected && response.status === 404) return "";
      throw new Error("network");
    }

    // Raw responses may be compressed or lack Content-Length. Bound both the
    // declared size and the actual bytes delivered by the browser.
    if (Number(response.headers.get("content-length")) > MAX_BYTES) {
      await response.body?.cancel().catch(() => {});
      throw new Error("size");
    }
    if (!response.body) return "";
    const reader = response.body.getReader();
    try {
      const bytes = new Uint8Array(MAX_BYTES);
      let length = 0;
      while (true) {
        const { value, done } = await reader.read();
        signal?.throwIfAborted();
        if (done) break;
        if (length + value.byteLength > MAX_BYTES) {
          await reader.cancel().catch(() => {});
          throw new Error("size");
        }
        bytes.set(value, length);
        length += value.byteLength;
      }
      return new TextDecoder().decode(bytes.subarray(0, length));
    } finally {
      reader.releaseLock();
    }
  } catch (error) {
    if (signal?.aborted) signal.throwIfAborted();
    if (error?.name === "AbortError" || error?.message === "size") throw error;
    throw new Error("network");
  }
}

/** Load a public repository on demand. Manifest parsing belongs to the editor. */
export async function importProject(input, { guide = "README.md", signal, fetchImpl = globalThis.fetch } = {}) {
  if (!guides.has(guide)) throw new Error("input");
  const repo = projectName(input);
  const load = file => readFile(RAW + "/" + repo + "/HEAD/" + file, fetchImpl, signal);
  const readme = (await load(guide)).replace(/\r\n?/g, "\n");
  if (!readme.trim()) throw new Error("readme");

  const root = await load("package.json");
  const path = childDirectory(readme);
  const child = path ? await load(path.split("/").map(encodeURIComponent).join("/") + "/package.json") : "";
  if (!root.trim() && !child.trim()) throw new Error("manifest");
  return { repo, readme, root: root.trim() ? root : "", child: child.trim() ? child : "", path };
}
