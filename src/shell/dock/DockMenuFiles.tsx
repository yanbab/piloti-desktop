import { ContextMenuItem, ContextMenuSeparator } from "@/ui/components/ui/context-menu";
import { useVfsList } from "@/ui/hooks/use-vfs";
import { useOpenPath } from "@/ui/hooks/use-open-path";

const MAX_FILES = 10;

/** The files at the top of a folder's, drive's or the Trash's menu in the Dock. */
export function DockMenuFiles({ path }: { path: string }) {
  const { openPath } = useOpenPath();
  const files = (useVfsList(path).data ?? [])
    .filter((e) => !e.name.startsWith("."))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true }))
    .slice(0, MAX_FILES);
  if (files.length === 0) return null;
  return (
    <>
      {files.map((e) => (
        <ContextMenuItem key={e.path} onClick={() => void openPath(e.path, { kind: e.kind, name: e.name })}>
          <span className="max-w-60 truncate">{e.name}</span>
        </ContextMenuItem>
      ))}
      <ContextMenuSeparator />
    </>
  );
}
