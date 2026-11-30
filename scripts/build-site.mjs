#!/usr/bin/env node
// Builds the website page docs/index.html from README.md and the template
// docs/index.template.html. Edit the template or the README, not index.html.
//
//   node scripts/build-site.mjs                  # docs/index.html
//   node scripts/build-site.mjs --brand Pilôti   # test another spelling of the name
//   node scripts/build-site.mjs --out /tmp/x.html
//
// Template language (small on purpose):
//   {{path}}                 value, HTML-escaped        {{{path}}}   value, as is
//   {{#each list}}…{{/each}} repeat; {{this}} is the item, {{@index}} its number
//   {{#if path}}…{{else}}…{{/if}}   a non-empty value (list, text) is true
// Paths are dotted (`shortcuts.head`); a name not found in the current item is
// looked up in the enclosing scopes. An unknown name is an error.

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

// ---------------------------------------------------------------- template

const TAG = /\{\{\{([\s\S]+?)\}\}\}|\{\{([\s\S]+?)\}\}/g;

export function escapeHtml(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Turns the template into a tree of text, value, each and if nodes. */
export function parseTemplate(tpl) {
  const root = { body: [] };
  const stack = [{ node: root, branch: "body" }];
  const top = () => stack[stack.length - 1];
  const push = (n) => top().node[top().branch].push(n);
  let last = 0;
  for (const m of tpl.matchAll(TAG)) {
    if (m.index > last) push({ text: tpl.slice(last, m.index) });
    last = m.index + m[0].length;
    if (m[1] !== undefined) {
      push({ path: m[1].trim(), raw: true });
      continue;
    }
    const tag = m[2].trim();
    if (tag.startsWith("#each ") || tag.startsWith("#if ")) {
      const kind = tag.startsWith("#each") ? "each" : "if";
      const node = { kind, path: tag.slice(kind.length + 1).trim(), body: [], else: [] };
      push(node);
      stack.push({ node, branch: "body" });
    } else if (tag === "else") {
      if (top().node.kind !== "if") throw new Error("{{else}} outside {{#if}}");
      top().branch = "else";
    } else if (tag === "/each" || tag === "/if") {
      const want = tag.slice(1);
      if (stack.length < 2 || top().node.kind !== want) throw new Error(`Unexpected {{${tag}}}`);
      stack.pop();
    } else {
      push({ path: tag, raw: false });
    }
  }
  if (stack.length > 1) throw new Error(`Unclosed {{#${top().node.kind}}}`);
  if (last < tpl.length) root.body.push({ text: tpl.slice(last) });
  return root.body;
}

function lookup(path, scopes) {
  const [head, ...rest] = path.split(".");
  for (let i = scopes.length - 1; i >= 0; i--) {
    const scope = scopes[i];
    let v;
    if (head === "this") v = scope.item;
    else if (head === "@index") v = scope.index;
    else if (scope.item !== null && typeof scope.item === "object" && head in scope.item) v = scope.item[head];
    else continue;
    for (const key of rest) v = v == null ? undefined : v[key];
    return v;
  }
  throw new Error(`Unknown name in template: ${path}`);
}

function run(nodes, scopes, out) {
  for (const n of nodes) {
    if ("text" in n) out.push(n.text);
    else if (!n.kind) {
      const v = lookup(n.path, scopes);
      out.push(v == null ? "" : n.raw ? String(v) : escapeHtml(v));
    } else if (n.kind === "each") {
      const list = lookup(n.path, scopes) ?? [];
      list.forEach((item, index) => run(n.body, [...scopes, { item, index }], out));
    } else {
      const v = lookup(n.path, scopes);
      const yes = Array.isArray(v) ? v.length > 0 : !!v;
      run(yes ? n.body : n.else, scopes, out);
    }
  }
}

export function render(tpl, data) {
  const out = [];
  run(parseTemplate(tpl), [{ item: data, index: 0 }], out);
  return out.join("");
}

// ------------------------------------------------------------------ README

/** `code`, **bold** and [links](url) to HTML. Links like ./docs/X.md go to GitHub. */
export function inline(md, repo) {
  const slots = [];
  const keep = (html) => `\u0000${slots.push(html) - 1}\u0000`;
  let s = md.replace(/`([^`]+)`/g, (_, c) => keep(`<code>${escapeHtml(c)}</code>`));
  s = escapeHtml(s)
    .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, text, href) => {
      const url = href.startsWith("./") ? `${repo}/blob/main/${href.slice(2)}` : href;
      const external = /^https?:/.test(url);
      return `<a class="link" href="${url}"${external ? ' target="_blank" rel="noopener"' : ""}>${text}</a>`;
    });
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => slots[+i]);
}

const cells = (line) => line.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());

/**
 * Reads the README: title, intro paragraphs, "### Group" lists under
 * "## Features", and the table under "## Keyboard Shortcuts".
 */
export function parseReadme(md, repo) {
  const lines = md.replace(/\r/g, "").split("\n");
  const data = { title: "", intro: [], features: [], shortcuts: null };
  let section = "";
  let para = [];
  let group = null;
  let table = [];
  const flush = () => {
    if (para.length && section === "intro") data.intro.push(inline(para.join(" "), repo));
    para = [];
  };
  let inFence = false;
  for (const line of lines) {
    if (/^```/.test(line)) { inFence = !inFence; continue; }
    if (inFence) continue;
    const h1 = line.match(/^# (.+)/);
    const h2 = line.match(/^## (.+)/);
    const h3 = line.match(/^### (.+)/);
    if (h1) { data.title = h1[1].trim(); section = "intro"; continue; }
    if (h2) { flush(); section = h2[1].trim().toLowerCase(); continue; }
    if (h3) { flush(); group = null; if (section === "features") data.features.push((group = { title: h3[1].trim(), items: [] })); continue; }
    if (section === "intro") {
      if (/^<|^\s*$/.test(line)) flush();
      else para.push(line.trim());
    } else if (section === "features") {
      const li = line.match(/^- (.+)/);
      if (li) (group ??= (data.features.push({ title: "", items: [] }), data.features.at(-1))).items.push(inline(li[1], repo));
    } else if (section === "keyboard shortcuts" && line.trim().startsWith("|")) {
      table.push(cells(line));
    }
  }
  flush();
  if (table.length >= 3) {
    // table[1] is the |:---|:---| separator
    data.shortcuts = { head: table[0].map((c) => inline(c, repo)), rows: table.slice(2).map((r) => r.map((c) => inline(c, repo))) };
  }
  for (const f of data.features) f.items = f.items.map((i) => i.replace(/\s+$/, ""));
  return data;
}

// -------------------------------------------------------------------- site

/** All values the template can use. `brand` is the short name ("Piloti"). */
export function siteData({ readme, pkg, brand }) {
  const repo = (pkg.repository?.url ?? pkg.repository ?? "https://github.com/yanbab/piloti-desktop").replace(/^git\+|\.git$/g, "");
  const parsed = parseReadme(readme, repo);
  const suffix = / Desktop$/.test(parsed.title) ? " Desktop" : "";
  const shortName = brand ?? parsed.title.replace(/ Desktop$/, "");
  return {
    name: shortName + suffix,
    brand: shortName,
    description: pkg.description ?? "",
    version: String(pkg.version ?? "").replace(/^(\d+\.\d+).*/, "$1"),
    repo,
    intro: parsed.intro,
    features: parsed.features,
    shortcuts: parsed.shortcuts,
  };
}

export function buildSite({ brand, out } = {}) {
  const readme = readFileSync(join(ROOT, "README.md"), "utf8");
  const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
  const tpl = readFileSync(join(ROOT, "docs/index.template.html"), "utf8");
  const html = render(tpl, siteData({ readme, pkg, brand }));
  const target = out ? resolve(out) : join(ROOT, "docs/index.html");
  writeFileSync(target, html);
  return target;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const opt = (name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };
  console.log(`wrote ${buildSite({ brand: opt("brand"), out: opt("out") })}`);
}
