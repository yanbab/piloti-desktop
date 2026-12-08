import { marked } from "marked";

/**
 * A page for the Markdown preview. It is shown in an iframe with an empty
 * `sandbox`: scripts in the text never run, so the HTML needs no cleaning.
 */
export function markdownDocument(source: string, dark: boolean): string {
  const body = marked.parse(source, { gfm: true, async: false });
  const c = dark
    ? { bg: "#242424", fg: "#ffffff", dim: "#9a9996", rule: "#3d3d3d", code: "#303030", link: "#78aeed" }
    : { bg: "#ffffff", fg: "#2e3436", dim: "#6f6f6f", rule: "#d9d9d9", code: "#f1f1f1", link: "#1c71d8" };
  return `<!doctype html><meta charset="utf-8"><base target="_blank"><style>
:root{color-scheme:${dark ? "dark" : "light"}}
body{margin:0;padding:20px 28px;background:${c.bg};color:${c.fg};font:15px/1.6 system-ui,"Adwaita Sans","Cantarell",sans-serif;overflow-wrap:anywhere}
h1,h2,h3,h4{line-height:1.25;margin:1.4em 0 .5em}h1{font-size:1.8em}h2{font-size:1.45em;border-bottom:1px solid ${c.rule};padding-bottom:.2em}h3{font-size:1.2em}
:first-child{margin-top:0}a{color:${c.link}}p,ul,ol,blockquote,pre,table{margin:0 0 1em}
code,pre{font-family:"Adwaita Mono","Source Code Pro",monospace;font-size:.9em;background:${c.code};border-radius:6px}code{padding:.1em .35em}
pre{padding:12px 14px;overflow:auto}pre code{padding:0;background:none}
blockquote{margin-left:0;padding-left:14px;border-left:3px solid ${c.rule};color:${c.dim}}
table{border-collapse:collapse}th,td{border:1px solid ${c.rule};padding:5px 10px}hr{border:0;border-top:1px solid ${c.rule}}
img{max-width:100%}li>p{margin:0}
</style><body>${body}`;
}
