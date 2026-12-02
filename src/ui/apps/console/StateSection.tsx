import { VFS_HOME } from "@/core/state/vfs-home";
import * as React from "react";
import { ObjectView, themeGitHubLight, themeOneDark } from "react-obj-view";
import { useDesktopSettings } from "@/ui/context/DesktopStateContext";
import { parseIniText } from "@/core/config/piloti-ini";
import { _ } from "@/core/util/i18n";
import { cn } from "@/core/util/utils";
import { vfsInspector } from "@/core/ports/vfs-inspector";
import type { StateFile } from "@/core/ports/state-source";
import { listVfsStateFiles } from "@/core/state/vfs-state";
import "react-obj-view/dist/react-obj-view.css";

import { InspectorJsonCard } from "@/ui/apps/console/InspectorJsonCard";
import { StorageModule, formatByteSize } from "@/ui/apps/console/StorageModule";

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
  label,
  open,
  themeMode,
  onToggle,
}: {
  file: StateFile;
  label: string;
  open: boolean;
  themeMode: string;
  onToggle: () => void;
}) {
  const content = file.content ?? "";
  const parsed = React.useMemo(() => (open ? parseStateFile(file.path, content) : null), [open, file.path, content]);
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className={cn(
          "flex w-full items-center justify-between gap-3 px-3.5 py-2 text-left transition-colors",
          open ? "bg-black/4 dark:bg-white/6" : "hover-fill:bg-black/3 dark:hover-fill:bg-white/4",
        )}
      >
        <div className="min-w-0 flex-1">
          <div className="truncate font-mono text-ui-small font-medium text-ui-label">{label}</div>
          <div className="font-mono text-ui-caption text-ui-label-tertiary">
            {formatByteSize(content.length)} · {file.updatedAt ? new Date(file.updatedAt).toLocaleString() : "—"}
          </div>
        </div>
      </button>
      {open && (
        <div className="border-t border-ui-separator/60 bg-black/[0.02] p-3 dark:bg-white/[0.02]">
          {parsed ? (
            <ObjectView
              valueGetter={() => parsed}
              name={file.name}
              expandLevel={2}
              style={
                {
                  ...(themeMode === "light" ? themeGitHubLight : themeOneDark),
                  backgroundColor: "transparent",
                  "--bigobjview-bg-color": "transparent",
                  fontSize: "var(--ui-font-body)",
                } as React.CSSProperties
              }
            />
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
  const stateRoots = [
    { label: "~/.config/piloti", prefix: `${VFS_HOME}/.config/piloti` },
    { label: "~/.local/state/piloti", prefix: `${VFS_HOME}/.local/state/piloti` },
    { label: "~/.local/share", prefix: `${VFS_HOME}/.local/share` },
    { label: "~/.cache/piloti", prefix: `${VFS_HOME}/.cache/piloti` },
  ];
  const allFiles = listVfsStateFiles().sort((a, b) => a.path.localeCompare(b.path));
  return (
    <div className="space-y-4">
      <InspectorJsonCard
        title={_("Settings")}
        data={settings}
        themeMode={settings.themeMode}
        expandLevel={2}
      />
      {stateRoots.map((group) => {
        const groupFiles = allFiles.filter(
          (f) =>
            f.path === group.prefix ||
            f.path.startsWith(`${group.prefix}/`)
        );
        return (
          <div
            key={group.prefix}
            className="overflow-hidden rounded-ui-box bg-ui-group"
          >
            <div className="flex items-center justify-between border-b border-ui-separator px-3.5 py-2">
              <span className="font-mono text-ui-body font-semibold text-ui-label">
                {group.label}
              </span>
              <span className="rounded-full bg-black/6 px-2 py-0.5 text-ui-caption font-medium text-ui-label-secondary dark:bg-white/10">
                {groupFiles.length}
              </span>
            </div>
            {groupFiles.length === 0 ? (
              <div className="px-3.5 py-4 text-ui-body text-ui-label-tertiary">
                {_("No files found.")}
              </div>
            ) : (
              <div className="divide-y divide-ui-separator">
                {groupFiles.map((file) => (
                  <StateFileRow
                    key={file.path}
                    file={file}
                    label={file.path.slice(group.prefix.length + 1) || file.name}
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
            )}
          </div>
        );
      })}
      {vfsInspector() && (
        <div className="overflow-hidden rounded-ui-box bg-ui-group">
          <div className="border-b border-ui-separator px-3.5 py-2 text-ui-body font-semibold text-ui-label">
            {_("Browser storage")}
          </div>
          <StorageModule className="h-[28rem]" />
        </div>
      )}
    </div>
  );
}
