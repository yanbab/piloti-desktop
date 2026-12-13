import type { Piloti } from "@/platform/shared/piloti";
import { runText } from "./exec";

export function parseGtk4HintFontMetrics(content: string): boolean {
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#") || line.startsWith(";")) continue;
    const match = /^gtk-hint-font-metrics\s*=\s*(.+)$/i.exec(line);
    if (match) {
      const val = match[1]!.trim().toLowerCase();
      return val === "true" || val === "1" || val === "yes";
    }
  }
  return false;
}

export { upsertIniKey as upsertGtkSettingsIni } from "@/core/theme/ini-edit";

export async function listInstalledFontFamilies(
  piloti: Piloti
): Promise<string[]> {
  const out = await runText(piloti, ["fc-list", "--format=%{family[0]}\n"]);
  if (!out) return [];
  const unique = new Set<string>();
  for (const raw of out.split(/\r?\n/)) {
    const name = raw.split(",")[0]?.trim();
    if (name) unique.add(name);
  }
  return Array.from(unique).sort((a, b) => a.localeCompare(b));
}
