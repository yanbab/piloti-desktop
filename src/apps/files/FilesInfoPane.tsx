/** The details of the selection, or of the folder shown. */
import type { AccentColorId } from "@/core/data/catalog";
import { ThumbnailFrame, useThumbnail } from "@/ui/hooks/use-thumbnail";
import * as React from "react";
import { useVfsList, useVfsFileInfo, useVfsStat } from "@/ui/hooks/use-vfs";
import { usePiloti } from "@/platform/shared/piloti";
import { BriefcaseIcon, StarIcon as LucideStarIcon, TagIcon } from "lucide-react";
import { AlertCircleIcon } from "@/ui/components/ui/symbols";
import { NicePathLabel } from "@/ui/components/elements/NicePathLabel";
import { InfoPane, InfoPaneHeader, InfoPaneRow, InfoPaneRows, useInfoPane } from "@/ui/components/ui/info-pane";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from "@/ui/components/ui/context-menu";
import { InfoPaneFilePreview } from "@/apps/files/info-previews";
import { tildePath } from "@/core/address/input";
import { WEB_VFS_HOME } from "@/core/files/vfs-paths";
import { inferMimeType } from "@/core/xdg/xdg-mimeapps";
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
  const mediaMeta = useFileMediaMeta(
    inspectedItem?.kind === "file" ? inspectedItem.path : undefined,
    inspectedItem?.name ?? "",
    piloti,
  );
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
          subtitle={multiSize !== "—" ? `${multiKind} · ${multiSize}` : multiKind}
        />
        <InfoPaneRows>
          <InfoPaneRow label={_("Path")} value={<CopyablePath path={currentPath} />} title={currentPath} />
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
        subtitle={displaySize}
      />
      <InfoPaneRows>
        <InfoPaneRow
          label={_("Path")}
          value={<CopyablePath path={inspectedItem?.path ?? currentPath} />}
          title={inspectedItem?.path ?? currentPath}
        />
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
        {!isTrashView && !isVirtualView && (
          <>
            <InfoPaneRow label={_("Access")} value={inspectedInfo ? accessLabel(inspectedInfo) : "—"} />
            {inspectedInfo && !inspectedInfo.ownedByUser && (
              <InfoPaneRow
                label={_("Owner")}
                value={inspectedInfo.owner === "root" ? _("System") : inspectedInfo.owner}
              />
            )}
          </>
        )}
      </InfoPaneRows>
      {mediaMeta.length > 0 && (
        <InfoPaneRows>
          {mediaMeta.map((row) => (
            <InfoPaneRow key={row.label} label={_(row.label)} value={row.value} />
          ))}
        </InfoPaneRows>
      )}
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
        <section className="flex flex-col gap-1.5">
          <h3 className="px-1 text-ui-body font-semibold text-ui-label-secondary">{_("Tags")}</h3>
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
                  <span className="truncate">{_(meta.label)}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </InfoPane>
  );
}

/** Copied by a click, or from its menu; text selected in it stays a selection. */
function CopyablePath({ path }: { path: string }) {
  const [copied, setCopied] = React.useState(false);
  const display = tildePath(path, WEB_VFS_HOME);
  const copy = () =>
    void navigator.clipboard?.writeText(path).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1200);
    });
  return (
    <ContextMenu>
      <ContextMenuTrigger
        render={
          <span
            role="button"
            tabIndex={0}
            title={copied ? _("Copied") : `${path}\n${_("Click to copy")}`}
            onClick={() => {
              if (!window.getSelection()?.toString()) copy();
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                copy();
              }
            }}
            className="cursor-default select-text hover:underline"
          />
        }
      >
        {copied ? _("Copied") : display}
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem onClick={copy}>{_("Copy")}</ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}

function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "—";
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

function useFileMediaMeta(
  path: string | undefined,
  name: string,
  piloti: ReturnType<typeof usePiloti>,
): { label: string; value: string }[] {
  const [meta, setMeta] = React.useState<{ label: string; value: string }[]>([]);
  React.useEffect(() => {
    setMeta([]);
    if (!path || typeof URL === "undefined" || typeof URL.createObjectURL !== "function") return;
    const mime = inferMimeType(name, "file");
    if (!mime.startsWith("image/") && !mime.startsWith("audio/") && !mime.startsWith("video/")) return;
    let alive = true;
    let objectUrl: string | undefined;
    void piloti.vfs
      .read(path)
      .then((bytes) => {
        if (!alive || !bytes) return;
        const copy = new Uint8Array(bytes.byteLength);
        copy.set(bytes);
        objectUrl = URL.createObjectURL(new Blob([copy], { type: mime }));
        if (mime.startsWith("image/")) {
          const img = new Image();
          img.onload = () => {
            if (alive && img.naturalWidth > 0 && img.naturalHeight > 0) {
              setMeta([{ label: "Dimensions", value: `${img.naturalWidth} × ${img.naturalHeight}` }]);
            }
            if (objectUrl) URL.revokeObjectURL(objectUrl);
          };
          img.onerror = () => {
            if (objectUrl) URL.revokeObjectURL(objectUrl);
          };
          img.src = objectUrl;
        } else {
          const el = document.createElement(mime.startsWith("video/") ? "video" : "audio");
          el.preload = "metadata";
          el.onloadedmetadata = () => {
            if (alive) {
              const rows: { label: string; value: string }[] = [];
              if (el instanceof HTMLVideoElement && el.videoWidth > 0 && el.videoHeight > 0) {
                rows.push({ label: "Dimensions", value: `${el.videoWidth} × ${el.videoHeight}` });
              }
              if (Number.isFinite(el.duration) && el.duration > 0) {
                rows.push({ label: "Duration", value: formatDuration(el.duration) });
              }
              setMeta(rows);
            }
            if (objectUrl) URL.revokeObjectURL(objectUrl);
          };
          el.onerror = () => {
            if (objectUrl) URL.revokeObjectURL(objectUrl);
          };
          el.src = objectUrl;
        }
      })
      .catch(() => undefined);
    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [path, name, piloti]);
  return meta;
}

/** "Read & Write", "Read Only" or "No Access", for the signed-in user. */
function accessLabel(info: { mode: number; ownedByUser: boolean }): string {
  const who = info.ownedByUser ? "owner" : "others";
  const read = hasPermission(info.mode, who, "read");
  const write = hasPermission(info.mode, who, "write");
  return read && write ? _("Read & Write") : read ? _("Read Only") : write ? _("Write Only") : _("No Access");
}
