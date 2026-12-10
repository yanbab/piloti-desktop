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
import { Button } from "@/ui/components/ui/button";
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
}: {
  file: StateFile;
  open: boolean;
  themeMode: string;
  onToggle: () => void;
}) {
  const content = file.content ?? "";
  const path = file.path.startsWith(`${VFS_HOME}/`) ? `~${file.path.slice(VFS_HOME.length)}` : file.path;
  const cut = path.lastIndexOf("/") + 1;
  const parsed = React.useMemo(() => (open ? parseStateFile(file.path, content) : null), [open, file.path, content]);
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className={cn(
          "flex w-full items-center justify-between gap-3 px-3.5 py-1.5 text-left transition-colors",
          open ? "bg-black/4 dark:bg-white/6" : "hover-fill:bg-black/3 dark:hover-fill:bg-white/4",
        )}
      >
        <span className="min-w-0 flex-1 truncate text-ui-body text-ui-label">
          <span className="text-ui-label-secondary">{path.slice(0, cut)}</span>
          <span className="font-semibold">{path.slice(cut)}</span>
        </span>
        <span className="shrink-0 text-ui-small text-ui-label-tertiary">
          {formatByteSize(content.length)} · {file.updatedAt ? new Date(file.updatedAt).toLocaleString() : "—"}
        </span>
      </button>
      {open && (
        <div className="border-t border-ui-separator/60 bg-black/[0.02] p-3 dark:bg-white/[0.02]">
          {parsed && (
            <div className="mb-2 flex justify-end">
              <Button size="sm" variant="secondary" onClick={() => void navigator.clipboard?.writeText(JSON.stringify(parsed, null, 2))}>
                {_("Copy as JSON")}
              </Button>
            </div>
          )}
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
  const files = listVfsStateFiles().sort((a, b) => a.path.localeCompare(b.path));
  return (
    <>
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
        <div className="overflow-hidden rounded-ui-box bg-ui-group">
          <div className="border-b border-ui-separator px-3.5 py-2 text-ui-body font-semibold text-ui-label">
            {_("Browser storage")}
          </div>
          <StorageModule className="h-[28rem]" />
        </div>
      )}
    </>
  );
}
