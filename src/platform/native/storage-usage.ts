/** Reads what fills the main disk, quick figures first. */
import {
  parseStorageUsage,
  STORAGE_FOLDERS_SCRIPT,
  STORAGE_TOTALS_SCRIPT,
  type StorageUsage,
} from "@/core/system/storage-usage";
import { runText } from "@/platform/native/exec";
import type { Piloti } from "@/platform/shared/piloti";

export async function readStorageUsage(
  piloti: { processes: Pick<Piloti["processes"], "run"> },
  onUsage: (usage: StorageUsage) => void,
): Promise<void> {
  const run = (script: string) => runText(piloti, ["env", "LC_ALL=C", "sh", "-c", script]);
  const totals = (await run(STORAGE_TOTALS_SCRIPT)) ?? "";
  const quick = parseStorageUsage(totals);
  if (!quick) return;
  onUsage(quick);
  const all = parseStorageUsage(`${totals}\n${(await run(STORAGE_FOLDERS_SCRIPT)) ?? ""}`);
  if (all) onUsage(all);
}
