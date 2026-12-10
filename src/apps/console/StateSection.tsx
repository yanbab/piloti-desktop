import { VFS_HOME } from "@/core/state/vfs-home";
import * as React from "react";
import { useDesktopSettings } from "@/ui/context/DesktopStateContext";
import { parseIniText } from "@/core/config/piloti-ini";
import { _ } from "@/core/util/i18n";
import { cn } from "@/core/util/utils";
import { vfsInspector } from "@/core/ports/vfs-inspector";
import type { StateFile } from "@/core/ports/state-source";
import { listVfsStateFiles } from "@/core/state/vfs-state";

import { JsonTree } from "@/apps/console/JsonTree";
import { InspectorJsonCard } from "@/apps/console/InspectorJsonCard";
import { GroupedFormAccordion } from "@/ui/components/ui/grouped-form";
import { ChevronDownIcon } from "@/ui/components/ui/symbols";
import { CopyIcon, ExternalLinkIcon } from "lucide-react";
import { useOpenPath } from "@/ui/hooks/use-open-path";
import { StorageModule, formatByteSize } from "@/apps/console/StorageModule";

/** What a state file holds, as an object when it is JSON or INI; read only once it is opened. */
function parseStateFile(path: string, content: string): Record<string, unknown> | unknown[] | null {
  try {
    if (path.endsWith(".json")) {
      const parsed: unknown = JSON.parse(content);
      return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : null;
    }
    if (path.endsWith(".ini")) return parseIniText(content);
  } catch {
    // shown as plain text
  }
  return null;
}

/** One file of the accordion: nothing is parsed or drawn until it is opened. */
function StateFileRow({
  file,
  open,
  themeMode,
  onToggle,
  onOpen,
}: {
  file: StateFile;
  open: boolean;
  themeMode: string;
  onToggle: () => void;
  onOpen: () => void;
}) {
  const content = file.content ?? "";
  const path = file.path.startsWith(`${VFS_HOME}/`) ? `~${file.path.slice(VFS_HOME.length)}` : file.path;
  const cut = path.lastIndexOf("/") + 1;
  const parsed = React.useMemo(() => (open ? parseStateFile(file.path, content) : null), [open, file.path, content]);
  const actionClass =
    "flex size-7 items-center justify-center rounded-ui-control text-ui-label-secondary hover-fill:bg-black/8 dark:hover-fill:bg-white/10";
  return (
    <div>
      <div
        className={cn(
          "flex items-center gap-1 pr-3 transition-colors",
          open ? "bg-black/4 dark:bg-white/6" : "hover-fill:bg-black/3 dark:hover-fill:bg-white/4",
        )}
      >
        <button type="button" aria-expanded={open} onClick={onToggle} className="flex min-w-0 flex-1 items-center gap-3 py-3 pl-4 text-left">
          <span className="min-w-0 flex-1 truncate text-ui-body text-ui-label">
            <span className="text-ui-label-secondary">{path.slice(0, cut)}</span>
            {path.slice(cut)}
          </span>
          <span className="shrink-0 text-ui-small text-ui-label-tertiary">
            {formatByteSize(content.length)} · {file.updatedAt ? new Date(file.updatedAt).toLocaleString() : "—"}
          </span>
        </button>
        <button type="button" aria-label={_("Open")} title={_("Open")} onClick={onOpen} className={actionClass}>
          <ExternalLinkIcon className="size-4" />
        </button>
        <button
          type="button"
          aria-label={_("Copy")}
          title={_("Copy")}
          onClick={() => void navigator.clipboard?.writeText(content)}
          className={actionClass}
        >
          <CopyIcon className="size-4" />
        </button>
        <button type="button" tabIndex={-1} aria-hidden onClick={onToggle} className={actionClass}>
          <ChevronDownIcon className={cn("size-4 transition-transform duration-150", open && "rotate-180")} />
        </button>
      </div>
      {open && (
        <div className="border-t border-ui-separator/60 bg-black/[0.02] p-3 dark:bg-white/[0.02]">
          {parsed ? (
            <JsonTree data={parsed} themeMode={themeMode} />
          ) : (
            <pre className="max-h-64 overflow-auto font-mono text-ui-small break-words whitespace-pre-wrap text-ui-label select-text">
              {content || "—"}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}

export function StateSection() {
  const settings = useDesktopSettings(["connectedWifi", "installedWebApps", "themeMode", "wifiEnabled"]);
  const [openPaths, setOpenPaths] = React.useState<ReadonlySet<string>>(() => new Set());
  const { openPath } = useOpenPath();
  const [storageOpen, setStorageOpen] = React.useState(false);
  const files = listVfsStateFiles().sort((a, b) => a.path.localeCompare(b.path));
  return (
    <div className="flex flex-col gap-4">
      <InspectorJsonCard title={_("Settings")} data={settings} themeMode={settings.themeMode} />
      <div className="shrink-0 divide-y divide-ui-separator overflow-hidden rounded-ui-box bg-ui-group">
        {files.length === 0 && (
          <div className="px-3.5 py-4 text-ui-body text-ui-label-tertiary">{_("No files found.")}</div>
        )}
        {files.map((file) => (
          <StateFileRow
            key={file.path}
            file={file}
            open={openPaths.has(file.path)}
            themeMode={settings.themeMode}
            onOpen={() => void openPath(file.path, { kind: "file" })}
            onToggle={() =>
              setOpenPaths((current) => {
                const next = new Set(current);
                if (!next.delete(file.path)) next.add(file.path);
                return next;
              })
            }
          />
        ))}
      </div>
      {vfsInspector() && (
        <GroupedFormAccordion
          title={_("Browser storage")}
          open={storageOpen}
          onOpenChange={setStorageOpen}
          className="shrink-0 overflow-hidden rounded-ui-box bg-ui-group"
        >
          <StorageModule className="h-[28rem]" />
        </GroupedFormAccordion>
      )}
    </div>
  );
}
