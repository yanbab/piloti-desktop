import { VFS_HOME } from "@/core/state/vfs-home";
import * as React from "react";
import { ObjectView, themeGitHubLight, themeOneDark } from "react-obj-view";
import { useDesktopSettings } from "@/ui/context/DesktopStateContext";
import { parseIniText } from "@/core/config/piloti-ini";
import { _ } from "@/core/util/i18n";
import { cn } from "@/core/util/utils";
import { vfsInspector } from "@/core/ports/vfs-inspector";
import { listVfsStateFiles } from "@/core/state/vfs-state";
import "react-obj-view/dist/react-obj-view.css";

import { InspectorJsonCard } from "@/ui/apps/console/InspectorJsonCard";
import { StorageModule, formatByteSize } from "@/ui/apps/console/StorageModule";

export function StateSection() {
  const settings = useDesktopSettings(["connectedWifi", "installedWebApps", "themeMode", "wifiEnabled"]);
  const [expandedStatePath, setExpandedStatePath] = React.useState<string | null>(null);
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
                {groupFiles.map((file) => {
                  const isOpen = expandedStatePath === file.path;
                  const content = file.content ?? "";
                  let parsedObj: Record<string, unknown> | unknown[] | null =
                    null;
                  if (file.path.endsWith(".json")) {
                    try {
                      const parsed = JSON.parse(content);
                      if (typeof parsed === "object" && parsed !== null) {
                        parsedObj = parsed as Record<string, unknown>;
                      }
                    } catch {
                      // fallback to plain text
                    }
                  } else if (file.path.endsWith(".ini")) {
                    try {
                      parsedObj = parseIniText(content);
                    } catch {
                      // fallback
                    }
                  }
                  return (
                    <div key={file.path}>
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedStatePath(isOpen ? null : file.path)
                        }
                        className={cn(
                          "flex w-full items-center justify-between gap-3 px-3.5 py-2 text-left transition-colors",
                          isOpen
                            ? "bg-black/4 dark:bg-white/6"
                            : "hover-fill:bg-black/3 dark:hover-fill:bg-white/4"
                        )}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-mono text-ui-small font-medium text-ui-label">
                            {file.path.slice(group.prefix.length + 1) || file.name}
                          </div>
                          <div className="font-mono text-ui-caption text-ui-label-tertiary">
                            {formatByteSize(content.length)} ·{" "}
                            {file.updatedAt
                              ? new Date(file.updatedAt).toLocaleString()
                              : "—"}
                          </div>
                        </div>
                      </button>
                      {isOpen && (
                        <div className="border-t border-ui-separator/60 bg-black/[0.02] p-3 dark:bg-white/[0.02]">
                          {parsedObj ? (
                            <ObjectView
                              valueGetter={() => parsedObj}
                              name={file.name}
                              expandLevel={2}
                              style={
                                {
                                  ...(settings.themeMode === "light"
                                    ? themeGitHubLight
                                    : themeOneDark),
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
                })}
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
