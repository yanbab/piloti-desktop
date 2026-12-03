import * as React from "react";
import { BugIcon, BugPlayIcon, CopyIcon, EraserIcon, PauseIcon, PlayIcon } from "lucide-react";
import { DEVLOG_CATEGORIES, formatDevlogLine, type DevlogCategory, type DevlogEntry } from "@/core/devlog/devlog";
import { _ } from "@/core/util/i18n";
import { HeaderBar, HeaderButton } from "@/ui/components/elements/header-bar";
import { HeaderSearch } from "@/ui/components/ui/header-search";
import { Button } from "@/ui/components/ui/button";
import { ChipToggles, LogView } from "@/ui/components/ui/log-view";
import { useWindowTitle } from "@/ui/hooks/use-window-title";
import type { LogsHost } from "@/ui/apps/logs/host";
import { appendLogEntries, chipSelection, matchesLogFilter } from "@/ui/apps/logs/filter";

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
        <HeaderBar.Title>{errorCount > 0 ? _("Logs (%s errors)", errorCount) : _("Logs")}</HeaderBar.Title>
        <HeaderBar.End>
          {watch && (
            <span className="text-ui-caption text-ui-label-secondary" title={watch.paths.length ? watch.paths.join("\n") : _("Open file watches")}>
              {_("Watchers")}: {watch.count}
            </span>
          )}
          <HeaderButton
            icon={verbose ? BugPlayIcon : BugIcon}
            label={_("Verbose")}
            aria-pressed={verbose}
            className={verbose ? "bg-black/10 dark:bg-white/15" : undefined}
            onClick={() => onVerbose(!verbose)}
          />
          <HeaderButton icon={paused ? PlayIcon : PauseIcon} label={paused ? _("Resume") : _("Pause")} onClick={() => setPaused((p) => !p)} />
          <HeaderButton icon={EraserIcon} label={_("Clear")} onClick={() => setEntries([])} />
          <HeaderButton
            icon={CopyIcon}
            label={_("Copy visible")}
            onClick={() => void navigator.clipboard?.writeText(entries.filter((e) => matchesLogFilter(e, filter)).map(formatDevlogLine).join("\n"))}
          />
          <Button variant="ghost" size="sm" onClick={host.openDevtools}>
            {_("DevTools")}
          </Button>
          <HeaderSearch open={searchOpen} onOpenChange={setSearchOpen} query={text} onQueryChange={setText} placeholder={_("Search")} />
        </HeaderBar.End>
      </HeaderBar>
      <div className="px-2 py-1">
        <ChipToggles
          options={DEVLOG_CATEGORIES.map((id) => ({ id, label: _(CATEGORY_LABELS[id]) }))}
          active={categories}
          onToggle={onChip}
        />
      </div>
      <LogView rows={rows} empty={_("Nothing logged yet.")} />
    </div>
  );
}
