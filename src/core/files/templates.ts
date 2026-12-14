import type { WebVfsEntry } from "@/core/files/vfs-paths";

/** A template's menu label: its name without the extension. */
export const templateLabel = (name: string): string => name.replace(/\.[a-z0-9]+$/i, "") || name;

/** A template's extension, dot included (`.odt`), the part its label leaves out; "" when none. */
export const templateExtension = (name: string): string => name.slice(templateLabel(name).length);

export interface TemplateMenu {
  /** Templates directly in the Templates folder. */
  top: WebVfsEntry[];
  /** One group per subfolder (one level), by name. */
  groups: { name: string; templates: WebVfsEntry[] }[];
}

/**
 * Splits the templates that `listFsTemplates` found (the Templates folder and one level of
 * subfolders) into the ones at the top and one group per subfolder.
 */
export function groupTemplates(entries: readonly WebVfsEntry[], templatesDir: string): TemplateMenu {
  const root = templatesDir.replace(/\/+$/, "");
  const top: WebVfsEntry[] = [];
  const byFolder = new Map<string, WebVfsEntry[]>();
  for (const entry of entries) {
    if (entry.parentPath.replace(/\/+$/, "") === root || !entry.parentPath.startsWith(`${root}/`)) {
      top.push(entry);
      continue;
    }
    const folder = entry.parentPath.slice(root.length + 1).split("/")[0]!;
    byFolder.set(folder, [...(byFolder.get(folder) ?? []), entry]);
  }
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
  return {
    top: top.sort(byName),
    groups: [...byFolder].map(([name, templates]) => ({ name, templates: templates.sort(byName) })).sort(byName),
  };
}
