/**
 * Items an app on its own (a module, the demo's iframe) dragged out of its
 * window (a native drag, `native-items.ts`): the shell moves, copies or links
 * them into the folder they were dropped on.
 */
import type { IconGridItem } from "@/core/files/desktop-icons";
import { parentPath } from "@/core/ports/vfs";
import { copyFsEntry } from "@/platform/shared/fs-bridge";
import { linkAppsWithUndo, moveWithUndo, recordCreated } from "@/platform/shared/fs-undo";
import type { Piloti } from "@/platform/shared/piloti";

export async function moveOrCopyFromApp(piloti: Piloti, items: readonly IconGridItem[], destPath: string, copy: boolean) {
  const ctx = { piloti };
  const apps = items.flatMap((i) => (i.appFile ? [{ appFile: i.appFile, name: i.name }] : []));
  if (apps.length > 0) {
    await linkAppsWithUndo(ctx, apps, destPath);
    return;
  }
  const paths = items
    .map((i) => i.path)
    .filter((p) => p !== destPath && !destPath.startsWith(`${p}/`));
  if (!copy) {
    const moving = paths.filter((p) => parentPath(p) !== destPath);
    if (moving.length > 0) await moveWithUndo(ctx, moving, destPath);
    return;
  }
  const created: string[] = [];
  for (const path of paths) {
    const copied = await copyFsEntry(piloti, path, destPath);
    if (copied) created.push(copied);
  }
  recordCreated(ctx, created, "Copy");
}
