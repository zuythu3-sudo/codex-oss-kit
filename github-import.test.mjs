import test from "node:test";
import assert from "node:assert/strict";
import { importProject, projectLink, readProjectLink } from "./github-import.mjs";

const base = "https://raw.githubusercontent.com/demo-owner/my.lib/HEAD/";
const fence = (...lines) => ["```sh", ...lines, "```"].join("\n");
const manifest = '{ "scripts": { "build": "never executed" } }\n';
const missing = () => new Response("", { status: 404 });

test("project links round-trip only the public slug and selected guide in the fragment", () => {
  assert.equal(projectLink("zuythu3-sudo/repropack", "AGENTS.md", "zh"),
    "https://zuythu3-sudo.github.io/codex-oss-kit/?lang=zh#repo=zuythu3-sudo%2Frepropack&guide=AGENTS.md");
  const repo = "Demo-owner/my.lib_2";
  for (const lang of ["en", "zh"]) {
    for (const guide of ["README.md", "AGENTS.md", "CONTRIBUTING.md"]) {
      const url = new URL(projectLink(repo, guide, lang));
      assert.equal(url.search, "?lang=" + lang);
      assert.deepEqual(readProjectLink(url.hash), { repo, guide });
      assert.deepEqual(readProjectLink("#guide=" + guide + "&repo=" + repo), { repo, guide });
    }
  }
});

test("links reject noncanonical slugs, credentials and unrecognized guides or languages", () => {
  for (const repo of [null, 1, "", " a/b", "a/b ", "a/b.git", "a/b/", "a/b%2Ftree",
    "https://github.com/a/b", "https://u:p@github.com/a/b", "a/ghp_fake", "a/github_pat_fake",
    "a/b?token=secret", "a/b#ref", "a/..", "a/b&key=1", "a/b\n"]) {
    assert.equal(projectLink(repo, "README.md", "en"), null);
    assert.equal(readProjectLink("#repo=" + encodeURIComponent(repo) + "&guide=README.md"), null);
  }
  for (const guide of [null, "readme.md", "docs/README.md", "AGENTS.md&secret=x", "package.json"]) {
    assert.equal(projectLink("a/b", guide, "zh"), null);
    assert.equal(readProjectLink("#repo=a%2Fb&guide=" + encodeURIComponent(guide)), null);
  }
  for (const lang of [null, "EN", "zh-CN", "zh#token=x", "en&token=x"]) {
    assert.equal(projectLink("a/b", "README.md", lang), null);
  }
});

test("a fragment requires both fields exactly once and no extras", () => {
  const pair = "repo=a%2Fb&guide=README.md";
  for (const hash of [null, 42, "", pair, "#?" + pair, "#repo=a/b", "#guide=README.md",
    "#repo=a/b&repo=a/b", "#guide=AGENTS.md&guide=README.md", "#" + pair + "&repo=a/b",
    "#" + pair + "&guide=README.md", "#" + pair + "&lang=en", "#" + pair + "&",
    "#&" + pair, "#repo=a%ZZb&guide=README.md", "#repo=a%252Fb&guide=README.md",
    "#repo=" + "a".repeat(512) + "/b&guide=README.md"]) {
    assert.equal(readProjectLink(hash), null);
  }
});

// All tests use a fake transport. A request beyond the supplied files fails.
function fixture(...responses) {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    assert.ok(responses.length);
    const item = responses.shift();
    if (item instanceof Error) throw item;
    return typeof item === "string" ? new Response(item) : item;
  };
  return { calls, fetchImpl };
}

test("only request fixed public files with no credentials or referrer", async () => {
  for (const input of ["demo-owner/my.lib", "https://github.com/demo-owner/my.lib",
    "https://github.com/demo-owner/my.lib/", "https://github.com/demo-owner/my.lib.git/"]) {
    const transport = fixture("```sh\r\nnpm test\r\n```", manifest);
    const { signal } = new AbortController();
    const project = await importProject(input, { ...transport, signal });
    assert.deepEqual(project, {
      repo: "demo-owner/my.lib", readme: fence("npm test"), root: manifest, child: "", path: "",
    });
    assert.deepEqual(transport.calls.map(c => c.url), [base + "README.md", base + "package.json"]);
    for (const { options } of transport.calls) {
      assert.equal(options.method, "GET");
      assert.equal(options.referrerPolicy, "no-referrer");
      assert.equal(options.credentials, "omit");
      assert.equal(options.redirect, "error");
      assert.equal(options.cache, "no-store");
      assert.equal(options.signal, signal);
    }
  }
});

test("import only the selected guide and infer its first script directory", async () => {
  for (const guide of ["README.md", "AGENTS.md", "CONTRIBUTING.md"]) {
    const readme = fence("npm ci && cd packages/web && npm run build");
    const transport = fixture(readme, manifest, manifest);
    const project = await importProject("demo-owner/my.lib", { ...transport, guide });
    assert.deepEqual(project, {
      repo: "demo-owner/my.lib", readme, root: manifest, child: manifest, path: "packages/web",
    });
    assert.deepEqual(transport.calls.map(c => c.url), [
      base + guide, base + "package.json", base + "packages/web/package.json",
    ]);
  }
});

test("missing selected guide never triggers fallback or package requests", async () => {
  for (const guide of ["AGENTS.md", "CONTRIBUTING.md"]) {
    const transport = fixture(missing());
    await assert.rejects(importProject("demo-owner/my.lib", { ...transport, guide }), { message: "readme" });
    assert.deepEqual(transport.calls.map(c => c.url), [base + guide]);
  }
});

test("reject unsupported guide names before any request", async () => {
  const transport = fixture();
  for (const guide of [
    null, 42, ["README.md"], {}, "", "readme.md", "AGENTS.md ", "docs/README.md",
    "../AGENTS.md", "CONTRIBUTING.md?token=x", "README.md#intro", "https://example.org/a",
  ]) {
    await assert.rejects(importProject("demo-owner/my.lib", { ...transport, guide }), { message: "input" });
  }
  assert.equal(transport.calls.length, 0);
});

test("reject malformed or sensitive input before any request", async () => {
  const transport = fixture();
  for (const input of [
    null, 42, "", "abc", "user/repo?token=example", "user/repo#main", "user/repo/tree/main",
    "owner/..", "owner/.git", "user/../repo", "https://github.com/user/./repo",
    "https://github.com/user/repo.git#part", "https://github.com/user/repo?x=1",
    "http://github.com/user/repo", "https://github.com.example.org/user/repo",
    "https://name:password@github.com/user/repo", "https://github.com:443/user/repo",
    "https://github.com/user/%2e%2e", "https://github.com/user/repo%2ftree", "user\\repo",
    "git@github.com:user/repo.git", "-user/repo", "user-/repo", "user--x/repo",
    "example/github_pat_fake", "user/ghp_fake", "a".repeat(40) + "/repo", "user/" + "a".repeat(101),
  ]) {
    await assert.rejects(importProject(input, transport), { message: "input" });
  }
  assert.equal(transport.calls.length, 0);
});

test("pick the first literal subdirectory with a script, encode each segment, and allow child only", async () => {
  const readme = [
    "cd outside && npm test",
    "```yaml", "cd fake && npm run dev", "```",
    fence("cd unused", "npm install"),
    fence("cd $APP && npm test"),
    fence("cd ../elsewhere", "npm run build"),
    fence("cd packages", 'cd "my app" && pnpm build'),
    fence("cd later && npm test"),
  ].join("\n");
  const transport = fixture(readme, missing(), manifest);
  const project = await importProject("demo-owner/my.lib", transport);
  assert.deepEqual(project, { repo: "demo-owner/my.lib", readme, root: "", child: manifest, path: "packages/my app" });
  assert.equal(transport.calls[2].url, base + "packages/my%20app/package.json");
  assert.equal(transport.calls.length, 3);
});

test("skip unknown or unsafe paths and never load a URL from README", async () => {
  const readme = [
    "/tmp", "..", "../outside", "a?query", "a#fragment", "https://example.org/",
    "a%2fb", "$APP", "<project>", "ghp_example", "x".repeat(101), ".git",
  ].map(path => fence("cd " + path + " && yarn dev")).join("\n");
  const transport = fixture(readme, manifest);
  const result = await importProject("demo-owner/my.lib", transport);
  assert.equal(result.path, "");
  assert.equal(transport.calls.length, 2);
});

test("missing first child never triggers probing for a later package", async () => {
  const readme = [fence("cd web && npm test"), fence("cd next && npm test")].join("\n");
  const transport = fixture(readme, "{ invalid JSON", missing());
  const result = await importProject("demo-owner/my.lib", transport);
  assert.equal(result.child, "");
  assert.equal(result.path, "web");
  assert.equal(result.root, "{ invalid JSON");
  assert.equal(transport.calls.length, 3);
});

test("distinguish missing files from fetch, redirect and HTTP failures", async () => {
  const readme = fence("cd web && npm run build");
  for (const [code, responses] of [
    ["readme", [missing()]], ["readme", [" \n"]],
    ["manifest", [readme, missing(), missing()]], ["manifest", ["Hello", " "]],
    ["network", [new TypeError("transport unavailable")]],
    ["network", [new Response("", { status: 302 })]],
    ["network", [{ status: 200, redirected: true }]],
    ["network", [readme, new Response("", { status: 403 })]],
    ["network", [readme, manifest, new Response("", { status: 500 })]],
  ]) {
    const transport = fixture(...responses);
    await assert.rejects(importProject("demo-owner/my.lib", transport), { message: code });
  }
});

test("limit each file by declared size and by bytes read across chunks", async () => {
  const text = "é".repeat(100_000);
  const exact = await importProject("demo-owner/my.lib", fixture(text, manifest));
  assert.equal(exact.readme, text);
  let cancelled = false;
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(150_000));
      controller.enqueue(new Uint8Array(50_001));
    },
    cancel() { cancelled = true; },
  });
  const readme = fence("cd web && npm run build");
  for (const parts of [
    [new Response("short", { headers: { "Content-Length": "200001" } })],
    [readme, text + "x"],
    [readme, manifest, new Response(stream, { headers: { "Content-Length": "10" } })],
  ]) {
    await assert.rejects(importProject("demo-owner/my.lib", fixture(...parts)), { message: "size" });
  }
  assert.equal(cancelled, true);
});

test("aborted imports do not initiate a request", async () => {
  const transport = fixture();
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(importProject("demo-owner/my.lib", { ...transport, signal: controller.signal }),
    { name: "AbortError" });
  assert.equal(transport.calls.length, 0);
});
