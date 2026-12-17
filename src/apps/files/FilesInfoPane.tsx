/** The details of the selection, or of the folder shown. */
import type { AccentColorId } from "@/core/data/catalog";
import { ThumbnailFrame, useThumbnail } from "@/ui/hooks/use-thumbnail";
import * as React from "react";
import { useVfsList, useVfsFileInfo, useVfsStat } from "@/ui/hooks/use-vfs";
import { usePiloti } from "@/platform/shared/piloti";
import { BriefcaseIcon, StarIcon as LucideStarIcon, TagIcon } from "lucide-react";
import { AlertCircleIcon } from "@/ui/components/ui/symbols";
import { NicePathLabel } from "@/ui/components/elements/NicePathLabel";
import { InfoPane, InfoPaneHeader, InfoPaneRow, InfoPaneRows, InfoPaneSection, useInfoPane } from "@/ui/components/ui/info-pane";
import { InfoPaneFilePreview } from "@/apps/files/info-previews";
import { hasPermission } from "@/core/files/permissions";
import { formatFileSize } from "@/core/files/file-size";
import { computeFolderSize } from "@/core/files/folder-size";
import { type IconGridItem } from "@/core/files/desktop-icons";
import { _, getLocale } from "@/core/util/i18n";
import { ThemeFolderIcon } from "@/ui/components/ui/folder-icon";
import { DynamicFileIcon } from "@/ui/components/folder-icons";
import { cn } from "@/core/util/utils";
import { EmblemBadges } from "@/ui/components/elements/emblem-badges";
import { EMBLEM_META, getEmblems, toggleEmblem, type EmblemId } from "@/platform/shared/emblems";

const itemCount = (n: number) => (n === 1 ? _("%d item", n) : _("%d items", n));

export interface FilesInfoPaneProps {
  pane: ReturnType<typeof useInfoPane>;
  currentPath: string;
  currentTitle: string;
  selectedIds: string[];
  selectedItems: readonly IconGridItem[];
  shownItems: readonly IconGridItem[];
  isVirtualListing: boolean;
  isVirtualView: boolean;
  isTrashView: boolean;
  isReading: boolean;
  accentColor: AccentColorId;
  piloti: ReturnType<typeof usePiloti>;
  realFilesystem: boolean;
  reloadDir: () => void;
}

export function FilesInfoPane({
  pane,
  currentPath,
  currentTitle,
  selectedIds,
  selectedItems,
  shownItems,
  isVirtualListing,
  isVirtualView,
  isTrashView,
  isReading,
  accentColor,
  piloti,
  realFilesystem,
  reloadDir,
}: FilesInfoPaneProps) {
  const isMultiSelection = selectedItems.length > 1;
  const inspectedItem =
    selectedIds.length === 1
      ? shownItems.find((i) => i.id === selectedIds[0])
      : null;
  const inspectedDirTarget =
    !isMultiSelection &&
    !isVirtualListing &&
    !isTrashView &&
    (!inspectedItem || inspectedItem.kind === "directory")
      ? (inspectedItem ? inspectedItem.path : currentPath)
      : null;
  const [dirSize, setDirSize] = React.useState<{
    path: string;
    bytes: number;
    truncated: boolean;
  } | null>(null);
  React.useEffect(() => {
    if (!inspectedDirTarget) {
      setDirSize(null);
      return;
    }
    const controller = new AbortController();
    setDirSize(null);
    void computeFolderSize(piloti.vfs, inspectedDirTarget, {
      signal: controller.signal,
    }).then((res) => {
      if (!controller.signal.aborted) {
        setDirSize({
          path: inspectedDirTarget,
          bytes: res.bytes,
          truncated: res.truncated,
        });
      }
    });
    return () => controller.abort();
  }, [inspectedDirTarget, piloti.vfs]);
  const statPath = inspectedItem
    ? (inspectedItem.path ?? inspectedItem.id)
    : isVirtualListing || isMultiSelection
      ? null
      : currentPath;
  const inspectedStat = useVfsStat(statPath).data;
  const inspectedInfo = useVfsFileInfo(statPath).data;
  const inspectedThumbnail =
    useThumbnail(
      inspectedItem?.path ?? "",
      inspectedItem?.name ?? "",
      inspectedItem?.kind ?? "directory",
      inspectedItem?.modifiedMs,
      Boolean(inspectedItem) && !inspectedItem?.thumbnailUrl,
    ) ?? inspectedItem?.thumbnailUrl;
  const inspectedChildren = useVfsList(
    inspectedItem?.kind === "directory" ? (inspectedItem.path ?? null) : null,
  ).data;

  if (isMultiSelection) {
    let fileCount = 0;
    let folderCount = 0;
    let knownBytes = 0;
    for (const item of selectedItems) {
      if (item.kind === "directory") {
        folderCount += 1;
      } else {
        fileCount += 1;
        if (typeof item.size === "number") knownBytes += item.size;
      }
    }
    const multiKind =
      fileCount > 0 && folderCount > 0
        ? _("%d files, %d folders", fileCount, folderCount)
        : folderCount > 0
          ? _("%d folders", folderCount)
          : _("%d files", fileCount);
    const multiSize =
      folderCount === 0
        ? formatFileSize(knownBytes)
        : fileCount > 0
          ? `${formatFileSize(knownBytes)} (+)`
          : "—";
    return (
      <InfoPane pane={pane}>
        <InfoPaneHeader
          icon={
            <ThemeFolderIcon
              accentColor={accentColor}
              opened={false}
              pathOrName={currentPath}
            />
          }
          title={_("%d items selected", selectedItems.length)}
          subtitle={
            <NicePathLabel path={currentPath} className="justify-center" />
          }
          detail={multiSize !== "—" ? `${multiKind} · ${multiSize}` : multiKind}
        />
        <InfoPaneRows>
          <InfoPaneRow label={_("Size")} value={multiSize} />
        </InfoPaneRows>
      </InfoPane>
    );
  }
  const inspectedPath =
    inspectedItem?.path ??
    (!isVirtualView && !isTrashView ? currentPath : undefined);
  const inspectedEmblems = inspectedPath
    ? getEmblems(inspectedPath)
    : [];
  const displayName = inspectedItem?.name ?? _(currentTitle);
  const displayKind = inspectedItem
    ? inspectedItem.kind === "directory"
      ? _("Folder")
      : inspectedItem.name.includes(".")
        ? _("%s File", inspectedItem.name.split(".").pop()?.toUpperCase() ?? "")
        : _("File")
    : _("Folder");
  const childCount = inspectedItem
    ? inspectedChildren?.filter((e) => !e.name.startsWith(".")).length
    : isReading
      ? undefined
      : shownItems.length;
  const folderBytesLabel =
    dirSize && dirSize.path === inspectedDirTarget
      ? `${formatFileSize(dirSize.bytes)}${dirSize.truncated ? "+" : ""}`
      : null;
  const displaySize =
    !inspectedItem || inspectedItem.kind === "directory"
      ? childCount !== undefined
        ? folderBytesLabel
          ? `${folderBytesLabel} (${itemCount(childCount)})`
          : itemCount(childCount)
        : (folderBytesLabel ?? "—")
      : inspectedStat?.size !== undefined
        ? formatFileSize(inspectedStat.size)
        : "—";
  const dateLabel = (ms: number | undefined) =>
    ms
      ? new Date(ms).toLocaleString(
          getLocale() === "fr" ? "fr-FR" : getLocale() === "es" ? "es-ES" : "en-US",
          { dateStyle: "medium", timeStyle: "short" },
        )
      : "—";
  const modifiedLabel = dateLabel(inspectedInfo?.modifiedMs ?? inspectedStat?.modifiedMs);
  const openedLabel = dateLabel(inspectedInfo?.accessedMs);
  const createdLabel = dateLabel(inspectedInfo?.createdMs);
  const emblemOrder: readonly EmblemId[] = [
    "favorite",
    "important",
    "work",
    "personal",
  ];
  return (
    <InfoPane pane={pane}>
      <InfoPaneHeader
        icon={
          <div className="relative [&>:first-child]:size-full">
          {inspectedItem?.kind === "file" && inspectedThumbnail ? (
            <ThumbnailFrame url={inspectedThumbnail} />
          ) : !inspectedItem || inspectedItem.kind === "directory" ? (
            <ThemeFolderIcon
              accentColor={accentColor}
              opened={false}
              pathOrName={inspectedItem?.path ?? currentPath}
            />
          ) : (
            <DynamicFileIcon
              accentColor={accentColor}
              name={inspectedItem.name}
              iconCandidates={inspectedItem.iconCandidates}
              isEmpty={inspectedItem.isEmpty}
            />
          )}
          <EmblemBadges emblems={inspectedEmblems} />
          </div>
        }
        title={displayName}
        subtitle={
          <NicePathLabel
            path={inspectedItem?.path ?? currentPath}
            className="justify-center"
          />
        }
        detail={`${displayKind} · ${displaySize}`}
      />
      <InfoPaneRows>
        <InfoPaneRow label={_("Size")} value={displaySize} />
        <InfoPaneRow label={_("Opened")} value={openedLabel} />
        <InfoPaneRow label={_("Modified")} value={modifiedLabel} />
        <InfoPaneRow label={_("Created")} value={createdLabel} />
        {inspectedItem?.kind === "file" &&
          // Only the demo counts opens.
          Boolean(inspectedItem.accessCount) && (
            <InfoPaneRow label={_("Opens")} value={inspectedItem.accessCount} />
          )}
        {/* What the user may do with it, read only: changing it here could
            lock the user out of a folder (Permissions was editable). */}
        {inspectedInfo && !isTrashView && !isVirtualView && (
          <>
            <InfoPaneRow label={_("Access")} value={accessLabel(inspectedInfo)} />
            {!inspectedInfo.ownedByUser && (
              <InfoPaneRow
                label={_("Owner")}
                value={inspectedInfo.owner === "root" ? _("System") : inspectedInfo.owner}
              />
            )}
          </>
        )}
      </InfoPaneRows>
      {inspectedPath &&
        !isTrashView &&
        !isVirtualView &&
        inspectedItem?.kind === "file" && (
          <InfoPaneFilePreview
            path={inspectedPath}
            name={inspectedItem.name}
            thumbnailUrl={inspectedThumbnail}
            piloti={piloti}
            systemServices={realFilesystem}
          />
        )}
      {inspectedPath && !isTrashView && (
        <InfoPaneSection title={_("Tags")}>
          <div className="ui-info-tags">
            {emblemOrder.map((emblem) => {
              const meta = EMBLEM_META[emblem];
              const active = inspectedEmblems.includes(emblem);
              const Icon =
                emblem === "favorite"
                  ? LucideStarIcon
                  : emblem === "important"
                    ? AlertCircleIcon
                    : emblem === "work"
                      ? BriefcaseIcon
                      : TagIcon;
              return (
                <button
                  key={emblem}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    toggleEmblem(inspectedPath, emblem);
                    reloadDir();
                  }}
                  className={cn("ui-info-tag", meta.colorClass)}
                >
                  <Icon className={cn(emblem === "favorite" && active && "fill-current")} />
                  {_(meta.label)}
                </button>
              );
            })}
          </div>
        </InfoPaneSection>
      )}
    </InfoPane>
  );
}

/** "Read & Write", "Read Only" or "No Access", for the signed-in user. */
function accessLabel(info: { mode: number; ownedByUser: boolean }): string {
  const who = info.ownedByUser ? "owner" : "others";
  const read = hasPermission(info.mode, who, "read");
  const write = hasPermission(info.mode, who, "write");
  return read && write ? _("Read & Write") : read ? _("Read Only") : write ? _("Write Only") : _("No Access");
}
