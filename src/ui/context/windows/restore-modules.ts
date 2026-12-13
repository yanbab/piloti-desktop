/** Brings back the separate windows of the last session. */
import { initAppModules, moduleDocument, resolveAppModuleByUrl } from "@/core/data/app-modules";
import { openAppModule } from "@/platform/shared/desktop-integration";
import type { Piloti } from "@/platform/shared/piloti";

/** All at once: windows of one app take turns by themselves (`openAppModule`). */
export async function restoreModuleWindows(piloti: Piloti, urls: readonly string[]): Promise<void> {
  if (urls.length === 0) return;
  await initAppModules();
  await Promise.all(
    urls.map(async (url) => {
      const mod = resolveAppModuleByUrl(url);
      if (!mod) return;
      const document = moduleDocument(url) ?? undefined;
      await openAppModule(piloti, mod.id, document).catch((error: unknown) =>
        console.warn(`[piloti] ${mod.id} was not reopened`, error),
      );
    }),
  );
}
