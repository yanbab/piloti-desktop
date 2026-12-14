import { useAppIcons } from "@/ui/components/app-icons";
import { DynamicFileIcon, inferFileBadge } from "@/ui/components/folder-icons";
import { isLottieIconUrl } from "@/ui/components/ui/lottie-icon";
import { inferFileVisual } from "@/core/files/desktop-icons";
import { templateExtension } from "@/core/files/templates";

/**
 * A file type's icon from its name alone (menus, lists of templates): the icon
 * theme's one for that type, as in Folders, else the drawn file with its badge.
 */
export function FileTypeIcon({ name, className }: { name: string; className?: string }) {
  const getAppIconUrl = useAppIcons()?.getAppIconUrl;
  const { iconCandidates } = inferFileVisual(name, "file");
  // Archives get the drawn icon in Folders too.
  const themed =
    inferFileBadge(name, iconCandidates) === "archive"
      ? undefined
      : iconCandidates.map((c) => getAppIconUrl?.(c)).find((url) => url && !isLottieIconUrl(url));
  if (themed) return <img src={themed} alt="" draggable={false} className={className} />;
  return <DynamicFileIcon name={name} iconCandidates={iconCandidates} className={className} />;
}

/** A "New…" menu entry: the type's icon, the label, and the extension on the right. */
export function NewFileMenuLabel({ fileName, label }: { fileName: string; label: string }) {
  const extension = templateExtension(fileName);
  return (
    <>
      <FileTypeIcon name={fileName} className="size-4 shrink-0 object-contain" />
      <span className="truncate">{label}</span>
      {extension && <span className="ui-menu-shortcut">{extension}</span>}
    </>
  );
}
