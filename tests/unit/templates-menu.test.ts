import { expect, test } from "bun:test";
import { groupTemplates, templateExtension, templateLabel } from "@/core/files/templates";
import type { WebVfsEntry } from "@/core/files/vfs-paths";

const file = (path: string): WebVfsEntry => {
  const slash = path.lastIndexOf("/");
  return { id: path, name: path.slice(slash + 1), kind: "file", path, parentPath: path.slice(0, slash) };
};

test("templates in subfolders become one group per folder, the others stay at the top", () => {
  const menu = groupTemplates(
    [
      file("/home/u/Templates/Letter.odt"),
      file("/home/u/Templates/Work/Invoice.ods"),
      file("/home/u/Templates/Work/Report.odt"),
      file("/home/u/Templates/Art/Poster.svg"),
      file("/home/u/Templates/Budget.ods"),
    ],
    "/home/u/Templates/",
  );
  expect(menu.top.map((t) => t.name)).toEqual(["Budget.ods", "Letter.odt"]);
  expect(menu.groups.map((g) => [g.name, g.templates.map((t) => t.name)])).toEqual([
    ["Art", ["Poster.svg"]],
    ["Work", ["Invoice.ods", "Report.odt"]],
  ]);
});

test("only one level: deeper files join the folder of the first level", () => {
  const menu = groupTemplates([file("/t/A/B/Deep.txt")], "/t");
  expect(menu.groups).toEqual([{ name: "A", templates: [file("/t/A/B/Deep.txt")] }]);
});

test("the label drops the extension", () => {
  expect(templateLabel("Invoice.ods")).toBe("Invoice");
  expect(templateLabel(".hidden")).toBe(".hidden");
});

test("the extension is what the label leaves out", () => {
  expect(templateExtension("Invoice.ods")).toBe(".ods");
  expect(templateExtension("Archive.tar.gz")).toBe(".gz");
  expect(templateExtension("README")).toBe("");
  expect(templateExtension(".hidden")).toBe("");
});
