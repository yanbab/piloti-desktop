import * as React from "react";
import { CopyIcon, EraserIcon, ListPlusIcon, PauseIcon, PlayIcon, RefreshCwIcon, WrenchIcon } from "lucide-react";
import { DEVLOG_CATEGORIES, formatDevlogLine, type DevlogCategory, type DevlogEntry } from "@/core/devlog/devlog";
import { _ } from "@/core/util/i18n";
import { HeaderBar, HeaderButton } from "@/ui/components/elements/header-bar";
import { Segmented } from "@/ui/components/ui/segmented";
import { HeaderSearch } from "@/ui/components/ui/header-search";
import { ChipToggles, LogView } from "@/ui/components/ui/log-view";
import { useWindowTitle } from "@/ui/hooks/use-window-title";
import { BootView, JournalView } from "@/apps/logs/SystemViews";
import type { LogsHost } from "@/apps/logs/host";
import { appendLogEntries, chipSelection, matchesLogFilter } from "@/apps/logs/filter";

/** How often the shell is asked for new lines while the window is open. */
const POLL_MS = 1000;

const CATEGORY_LABELS: Record<DevlogCategory, string> = {
  console: "Console",
  vfs: "Files",
  api: "API",
  window: "Windows",
  module: "Modules",
  startup: "Startup",
  ipc: "IPC",
};

export function LogsApp({ host }: { host: LogsHost }) {
  const [entries, setEntries] = React.useState<DevlogEntry[]>([]);
  const [categories, setCategories] = React.useState<ReadonlySet<DevlogCategory>>(() => new Set(DEVLOG_CATEGORIES));
  const [text, setText] = React.useState("");
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [verbose, setVerbose] = React.useState(false);
  const [paused, setPaused] = React.useState(false);
  const [watch, setWatch] = React.useState<{ count: number; paths: string[] } | undefined>();
  const lastId = React.useRef(0);
  const [source, setSource] = React.useState<"shell" | "journal" | "boot">("shell");
  const [refresh, setRefresh] = React.useState(0);

  React.useEffect(() => {
    if (paused) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try {
        const result = await host.read(lastId.current, 1000);
        const { entries: fresh, lastId: newest } = result;
        if (stopped) return;
        setWatch(result.watchers === undefined ? undefined : { count: result.watchers, paths: result.watchedPaths ?? [] });
        // The shell restarted: its ids begin again.
        if (newest < lastId.current) {
          lastId.current = 0;
          setEntries([]);
        } else if (fresh.length > 0) {
          lastId.current = fresh[fresh.length - 1]!.id;
          setEntries((current) => appendLogEntries(current, fresh));
        }
      } catch {
        /* the shell is busy or gone: ask again */
      }
      if (!stopped) timer = setTimeout(tick, POLL_MS);
    };
    void tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [host, paused]);

  const onVerbose = (on: boolean) => {
    setVerbose(on);
    void host.setVerbose(on).catch(() => setVerbose(!on));
  };
  // Quiet again when the window closes, so nobody pays for a log nobody reads.
  React.useEffect(() => () => void host.setVerbose(false).catch(() => undefined), [host]);

  const errorCount = React.useMemo(() => entries.filter((e) => e.level === "error").length, [entries]);
  useWindowTitle(errorCount > 0 ? _("Logs (%s errors)", errorCount) : null);

  const filter = React.useMemo(() => ({ categories, level: "debug" as const, text }), [categories, text]);
  const rows = React.useMemo(
    () =>
      entries
        .filter((e) => matchesLogFilter(e, filter))
        .map((e) => ({
          id: e.id,
          time: new Date(e.ts).toLocaleTimeString(undefined, { hour12: false }),
          level: e.level,
          category: e.category,
          message: e.message,
          ms: e.ms,
        })),
    [entries, filter],
  );

  const onChip = (id: DevlogCategory, event: React.MouseEvent) =>
    setCategories((current) =>
      chipSelection(DEVLOG_CATEGORIES, current, id, event.shiftKey ? "toggle" : event.ctrlKey || event.metaKey ? "except" : "only"),
    );

  return (
    <div className="flex h-full w-full flex-col overflow-hidden">
      <HeaderBar>
        <HeaderBar.Title interactive>
          <Segmented
            value={source}
            onChange={setSource}
            options={[
              { id: "shell", label: _("Desktop") },
              { id: "journal", label: _("System") },
              { id: "boot", label: _("Boot") },
            ]}
          />
        </HeaderBar.Title>
        <HeaderBar.End>
          {source !== "boot" && <HeaderSearch open={searchOpen} onOpenChange={setSearchOpen} query={text} onQueryChange={setText} placeholder={_("Search")} />}
          {source !== "shell" && (
            <HeaderButton icon={RefreshCwIcon} label={_("Refresh")} onClick={() => setRefresh((n) => n + 1)} />
          )}
          {source === "shell" && (
            <>
          <HeaderButton
            icon={ListPlusIcon}
            label={watch ? `${_("Verbose")} (${_("Watchers")}: ${watch.count})` : _("Verbose")}
            aria-pressed={verbose}
            onClick={() => onVerbose(!verbose)}
          />
          <HeaderButton icon={paused ? PlayIcon : PauseIcon} label={paused ? _("Resume") : _("Pause")} aria-pressed={paused} onClick={() => setPaused((p) => !p)} />
          <HeaderButton icon={EraserIcon} label={_("Clear")} onClick={() => setEntries([])} />
          <HeaderButton
            icon={CopyIcon}
            label={_("Copy visible")}
            onClick={() => void navigator.clipboard?.writeText(entries.filter((e) => matchesLogFilter(e, filter)).map(formatDevlogLine).join("\n"))}
          />
            </>
          )}
          <HeaderButton icon={WrenchIcon} label={_("DevTools")} onClick={host.openDevtools} />
        </HeaderBar.End>
      </HeaderBar>
      {source === "journal" && <JournalView host={host} query={text} refresh={refresh} />}
      {source === "boot" && <BootView host={host} refresh={refresh} />}
      {source === "shell" && (
        <>
      <div className="px-2 py-1">
        <ChipToggles
          options={DEVLOG_CATEGORIES.map((id) => ({ id, label: _(CATEGORY_LABELS[id]) }))}
          active={categories}
          onToggle={onChip}
        />
      </div>
      <LogView rows={rows} empty={_("Nothing logged yet.")} />
        </>
      )}
    </div>
  );
}
