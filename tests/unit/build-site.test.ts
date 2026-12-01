import { describe, expect, test } from "bun:test";
import { render, parseReadme, siteData } from "../../scripts/build-site.mjs";

describe("site template language", () => {
  test("escapes values, keeps raw ones", () => {
    expect(render("{{a}} {{{a}}}", { a: "<b>" })).toBe("&lt;b&gt; <b>");
  });
  test("each with this, @index and outer names", () => {
    expect(render("{{#each l}}{{@index}}{{this}}{{x}};{{/each}}", { l: ["a", "b"], x: "!" })).toBe("0a!;1b!;");
  });
  test("if / else on lists and text", () => {
    const t = "{{#if l}}yes{{else}}no{{/if}}";
    expect(render(t, { l: [] })).toBe("no");
    expect(render(t, { l: [1] })).toBe("yes");
    expect(render(t, { l: null })).toBe("no");
  });
  test("an unknown name is an error", () => {
    expect(() => render("{{nope}}", {})).toThrow();
    expect(() => render("{{#each a}}", { a: [] })).toThrow();
  });
});

const README = `# Foo Desktop

An **intro** with [a link](./docs/X.md).

## Features

### Shell
- one \`code\`
- two

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| \`A\` | Do <it> |
`;

describe("README to site data", () => {
  test("reads title, intro, features and shortcuts", () => {
    const d = parseReadme(README, "https://x/r");
    expect(d.title).toBe("Foo Desktop");
    expect(d.intro[0]).toContain("<b>intro</b>");
    expect(d.intro[0]).toContain('href="https://x/r/blob/main/docs/X.md"');
    expect(d.features).toEqual([{ title: "Shell", items: ["one <code>code</code>", "two"] }]);
    expect(d.shortcuts.rows).toEqual([["<code>A</code>", "Do &lt;it&gt;"]]);
  });
  test("brand override renames the site name only", () => {
    const d = siteData({ readme: README, pkg: { version: "1.2.3" }, brand: "Fôo" });
    expect(d.name).toBe("Fôo Desktop");
    expect(d.version).toBe("1.2");
  });
});
