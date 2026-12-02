import * as React from "react";
import { DatabaseIcon } from "lucide-react";
import { ObjectView, themeGitHubLight, themeOneDark } from "react-obj-view";
import { useSidebarKeyboardNav } from "@/ui/hooks/use-sidebar-keyboard-nav";
import { useDesktopSettings } from "@/ui/context/DesktopStateContext";
import { abbreviateDataImageUri } from "@/core/util/console-store";
import { _ } from "@/core/util/i18n";
import { cn } from "@/core/util/utils";
import { vfsInspector } from "@/core/ports/vfs-inspector";
import "react-obj-view/dist/react-obj-view.css";

interface StorageEntry {
  key: string;
  rawValue: string;
  byteSize: number;
  isJson: boolean;
  formattedJson: string | null;
  parsedJson?: unknown;
}

function formatStorageKeyLabel(key: string): string {
  return key.replace(/^(?:piloti|residence)\./i, "").replace(/\.v\d+$/i, "");
}

interface DataImagePreview {
  label: string;
  src: string;
}

function isDataImageUri(val: string): boolean {
  return /^data:image\/[a-z0-9.+-]+(?:;[^,]*)?,/i.test(val.trim());
}

function extractDataImages(entry: StorageEntry): DataImagePreview[] {
  const trimmed = entry.rawValue.trim();
  if (isDataImageUri(trimmed)) {
    return [{ label: entry.key, src: trimmed }];
  }
  if (!entry.isJson) return [];

  const found: DataImagePreview[] = [];
  const visit = (node: unknown, path: string) => {
    if (found.length >= 256) return;
    if (typeof node === "string") {
      if (isDataImageUri(node)) {
        found.push({ label: path || entry.key, src: node.trim() });
      }
      return;
    }
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i += 1) {
        visit(node[i], `${path}[${i}]`);
      }
      return;
    }
    if (typeof node === "object" && node !== null) {
      for (const [k, v] of Object.entries(node)) {
        visit(v, path ? `${path}.${k}` : k);
      }
    }
  };

  try {
    visit(JSON.parse(entry.rawValue), "");
  } catch {
    // ignore
  }
  return found;
}

export function formatByteSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function readLocalStorageEntries(): StorageEntry[] {
  const rawEntries = vfsInspector()?.backingStorage() ?? [];
  const encoder =
    typeof TextEncoder !== "undefined" ? new TextEncoder() : null;
  const entries: StorageEntry[] = [];
  for (const item of rawEntries) {
    const { key, value: rawValue } = item;
    const byteSize = encoder ? encoder.encode(rawValue).length : rawValue.length;
    let isJson = false;
    let formattedJson: string | null = null;
    let parsedJson: unknown;
    try {
      const parsed: unknown = JSON.parse(rawValue);
      isJson = true;
      formattedJson = JSON.stringify(
        parsed,
        (_k, val) => (typeof val === "string" ? abbreviateDataImageUri(val) : val),
        2
      );
      parsedJson = JSON.parse(formattedJson);
    } catch {
      // Plain non-JSON string value
    }
    entries.push({ key, rawValue, byteSize, isJson, formattedJson, parsedJson });
  }
  entries.sort((a, b) => a.key.localeCompare(b.key));
  return entries;
}

export function StorageModule({ className }: { className?: string }) {
  const settings = useDesktopSettings(["connectedWifi", "installedWebApps", "themeMode", "wifiEnabled"]);
  const [entries, setEntries] = React.useState<StorageEntry[]>(() =>
    readLocalStorageEntries()
  );
  const [selectedKey, setSelectedKey] = React.useState<string | null>(
    () => entries[0]?.key ?? null
  );
  const storageSidebarRef = React.useRef<HTMLElement | null>(null);
  const storageContentRef = React.useRef<HTMLDivElement | null>(null);
  const {
    highlightedId: highlightedStorageKey,
    onSidebarKeyDown: onStorageSidebarKeyDown,
    onSidebarKeyUp: onStorageSidebarKeyUp,
    onContentKeyDown: onStorageContentKeyDown,
  } = useSidebarKeyboardNav({
    itemIds: entries.map((e) => e.key),
    activeId: selectedKey ?? entries[0]?.key ?? null,
    onActivate: (key) => setSelectedKey(key),
    sidebarRef: storageSidebarRef,
    contentRef: storageContentRef,
  });

  const refresh = React.useCallback(() => {
    const next = readLocalStorageEntries();
    setEntries(next);
    setSelectedKey((prev) =>
      prev && next.some((item) => item.key === prev)
        ? prev
        : (next[0]?.key ?? null)
    );
  }, []);

  React.useEffect(() => {
    refresh();
    const handleStorage = () => refresh();
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, [refresh]);

  const activeEntry = React.useMemo(
    () =>
      entries.find((entry) => entry.key === selectedKey) ??
      entries[0] ??
      null,
    [entries, selectedKey]
  );

  const activeDisplayValue = activeEntry
    ? activeEntry.formattedJson !== null
      ? activeEntry.formattedJson
      : abbreviateDataImageUri(activeEntry.rawValue)
    : "";

  const activeImages = React.useMemo(
    () => (activeEntry ? extractDataImages(activeEntry) : []),
    [activeEntry]
  );

  const groupedStorageEntries = React.useMemo(() => {
    // "piloti.web.vfs.favorites.v1" -> section "VFS", entry "Favorites".
    const ACRONYMS: Record<string, string> = { vfs: "VFS", xdg: "XDG", usb: "USB", ini: "INI" };
    const capitalize = (text: string): string => {
      const words = text.replace(/[-_]+/g, " ").trim();
      if (!words) return "";
      const lower = words.toLowerCase();
      return ACRONYMS[lower] ?? words.charAt(0).toUpperCase() + words.slice(1);
    };
    const classify = (key: string): { section: string; shortLabel: string } => {
      const bare = key
        .replace(/^(?:piloti|residence)[.-]/i, "")
        .replace(/^web[.-]/i, "")
        .replace(/\.v\d+$/i, "");
      const dot = bare.split(".").filter(Boolean);
      let head = dot[0] ?? bare;
      let rest = dot.slice(1).join(" ");
      if (dot.length <= 1) {
        const dash = head.indexOf("-");
        if (dash > 0) {
          rest = head.slice(dash + 1);
          head = head.slice(0, dash);
        }
      }
      return { section: capitalize(head) || "Other", shortLabel: capitalize(rest) || _("Default") };
    };

    const map = new Map<string, Array<{ entry: StorageEntry; shortLabel: string }>>();
    for (const entry of entries) {
      const { section, shortLabel } = classify(entry.key);
      const list = map.get(section) ?? [];
      list.push({ entry, shortLabel });
      map.set(section, list);
    }
    return [...map.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([section, items]) => ({ section, items }));
  }, [entries]);

  return (
    <div className={cn("flex min-h-0 flex-1 flex-col", className)}>
      {/* Split Explorer */}
      {entries.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center text-ui-label-secondary">
          <DatabaseIcon className="size-7 opacity-40" />
          <div className="text-ui-body font-medium">
            {_("No keys stored in localStorage.")}
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1">
          {/* Left: Sectioned Sidebar with simple labels */}
          <aside
            ref={storageSidebarRef}
            onKeyDown={onStorageSidebarKeyDown}
            onKeyUp={onStorageSidebarKeyUp}
            className="w-40 shrink-0 space-y-3 overflow-y-auto border-r border-ui-separator bg-ui-sidebar p-2 sm:w-44"
          >
            {groupedStorageEntries.map((group) => (
              <div key={group.section} className="space-y-0.5">
                <div className="px-2.5 pb-1 text-ui-caption font-semibold tracking-wider text-ui-dim uppercase">
                  {group.section}
                </div>
                {group.items.map(({ entry, shortLabel }) => {
                  const isSelected = highlightedStorageKey === entry.key;
                  return (
                    <button
                      key={entry.key}
                      type="button"
                      data-sidebar-item={entry.key}
                      onClick={() => setSelectedKey(entry.key)}
                      className={cn(
                        "flex w-full items-center rounded-ui-control px-3 py-1.5 text-left transition-colors",
                        isSelected
                          ? "bg-ui-accent font-medium text-white shadow-xs"
                          : "font-normal text-ui-label/85 hover-fill:bg-black/5 dark:hover-fill:bg-white/6"
                      )}
                    >
                      <span className="truncate text-ui-body font-medium">
                        {shortLabel}
                      </span>
                    </button>
                  );
                })}
              </div>
            ))}
          </aside>

          {/* Right: Selected Entry Value Inspector with small key header */}
          {activeEntry ? (
            <div
              ref={storageContentRef}
              onKeyDown={onStorageContentKeyDown}
              className="flex min-w-0 flex-1 flex-col overflow-hidden bg-black/2 dark:bg-white/2"
            >
              <div className="flex shrink-0 items-center justify-between border-b border-ui-separator bg-ui-window/60 px-4 py-1.5">
                <span className="truncate font-mono text-ui-small font-medium text-ui-dim select-text">
                  {activeEntry.key}
                </span>
                <span className="shrink-0 font-mono text-ui-caption text-ui-dim tabular-nums">
                  {activeEntry.rawValue.length} chars
                </span>
              </div>
              <div className="min-h-0 flex-1 overflow-auto p-4">
                {activeImages.length > 0 && (
                  <div className="mb-4 flex flex-wrap gap-3 border-b border-ui-separator pb-4">
                    {activeImages.map((img) => (
                      <div
                        key={img.label}
                        className="flex flex-col gap-1.5 rounded-ui-control bg-black/4 p-2 dark:bg-white/5"
                      >
                        <img
                          src={img.src}
                          alt={img.label}
                          className="max-h-[512px] max-w-[512px] rounded object-contain"
                        />
                        <span className="max-w-[512px] truncate font-mono text-ui-caption text-ui-label-secondary">
                          {img.label}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
                {activeEntry.isJson &&
                typeof activeEntry.parsedJson === "object" &&
                activeEntry.parsedJson !== null ? (
                  <div className="rounded-ui-box bg-ui-group p-3.5">
                    <ObjectView
                      key={activeEntry.key}
                      valueGetter={() => activeEntry.parsedJson}
                      name={formatStorageKeyLabel(activeEntry.key)}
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
                  </div>
                ) : (
                  <pre className="rounded-ui-box bg-ui-group p-3.5 font-mono text-ui-body leading-relaxed break-words whitespace-pre-wrap text-ui-label select-text">
                    {activeDisplayValue}
                  </pre>
                )}
              </div>
            </div>
          ) : (
            <div className="flex flex-1 items-center justify-center p-4 text-ui-body text-ui-label-tertiary">
              {_("Select a key to inspect its stored state.")}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

