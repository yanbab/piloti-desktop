import * as React from "react";
import { CopyIcon, DownloadIcon, EraserIcon, LayersIcon, PauseIcon, PlayIcon, RefreshCwIcon, WrenchIcon } from "lucide-react";
import { DEVLOG_CATEGORIES, type DevlogCategory, type DevlogEntry, type DevlogLevel } from "@/core/devlog/devlog";
import { _ } from "@/core/util/i18n";
import { HeaderBar, HeaderButton } from "@/ui/components/elements/header-bar";
import { Segmented } from "@/ui/components/ui/segmented";
import { SearchField } from "@/ui/components/ui/search-field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/ui/components/ui/select";
import { ChipToggles, LogToolbar, LogView, RecordButton, type LogViewRow } from "@/ui/components/ui/log-view";
import { useWindowTitle } from "@/ui/hooks/use-window-title";
import { BootView, useJournal } from "@/apps/logs/SystemViews";
import type { LogsHost } from "@/apps/logs/host";
import { groupLogRows } from "@/apps/logs/groups";
import { appendLogEntries, chipSelection, matchesLogRow } from "@/apps/logs/filter";

const ALL_SERVICES = "";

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
  const [level, setLevel] = React.useState<DevlogLevel>("debug");
  const [service, setService] = React.useState(ALL_SERVICES);
  const [grouped, setGrouped] = React.useState(true);
  const searchRef = React.useRef<HTMLDivElement>(null);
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

  const journal = useJournal(host, source === "journal", refresh);
  const shellRows = React.useMemo<LogViewRow[]>(
    () =>
      entries
        .filter((e) => categories.has(e.category))
        .map((e) => ({ key: String(e.id), ts: e.ts, level: e.level, source: e.category, message: e.message, ms: e.ms })),
    [entries, categories],
  );
  const sourceRows = source === "journal" ? journal.rows : shellRows;
  const services = React.useMemo(() => {
    const counts = new Map<string, number>();
    for (const row of journal.rows) counts.set(row.source, (counts.get(row.source) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1]);
  }, [journal.rows]);
  const rows = React.useMemo(() => {
    const matching = sourceRows.filter(
      (r) => (source !== "journal" || !service || r.source === service) && matchesLogRow(r, level, text),
    );
    return grouped ? groupLogRows(matching) : matching;
  }, [sourceRows, source, service, level, text, grouped]);

  const levels = [
    { value: "debug", label: _("All levels") },
    { value: "warn", label: _("Warnings and errors") },
    { value: "error", label: _("Errors only") },
  ];
  const serviceItems = [
    { value: ALL_SERVICES, label: _("All services") },
    ...services.map(([name, count]) => ({ value: name, label: `${name} (${count})` })),
  ];

  const visibleText = () =>
    rows
      .map((r) => `${new Date(r.ts).toISOString().slice(11, 23)} ${r.level.toUpperCase().padEnd(5)} ${r.source} ${r.message}${(r.count ?? 1) > 1 ? ` (×${r.count})` : ""}`)
      .join("\n");
  const copy = () => void navigator.clipboard?.writeText(visibleText());
  const [exported, setExported] = React.useState<string>();
  const exportLog = () => {
    const name = `piloti-log-${new Date().toISOString().slice(0, 19).replace(/:/g, "-")}.txt`;
    void host.save(name, `${visibleText()}\n`).then(
      () => setExported(_("Saved to Downloads: %s", name)),
      () => setExported(_("Could not save the log")),
    );
  };

  const onChip = (id: DevlogCategory, event: React.MouseEvent) =>
    setCategories((current) =>
      chipSelection(DEVLOG_CATEGORIES, current, id, event.shiftKey ? "toggle" : event.ctrlKey || event.metaKey ? "except" : "only"),
    );

  return (
    <div
      className="flex h-full w-full flex-col overflow-hidden"
      onKeyDown={(e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === "f") {
          e.preventDefault();
          searchRef.current?.querySelector("input")?.focus();
        }
      }}
    >
      <HeaderBar>
        <HeaderBar.Start>
          <Segmented
            value={source}
            onChange={setSource}
            options={[
              { id: "shell", label: _("Desktop") },
              { id: "journal", label: _("System") },
              { id: "boot", label: _("Boot") },
            ]}
          />
        </HeaderBar.Start>
        <HeaderBar.End>
          {source !== "shell" && (
            <HeaderButton icon={RefreshCwIcon} label={_("Refresh")} onClick={() => setRefresh((n) => n + 1)} />
          )}
          {source === "shell" && (
            <>
              <RecordButton
                label={watch ? `${_("Verbose")} (${_("Watchers")}: ${watch.count})` : _("Verbose")}
                recording={verbose}
                onClick={() => onVerbose(!verbose)}
              />
              <HeaderButton icon={paused ? PlayIcon : PauseIcon} label={paused ? _("Resume") : _("Pause")} aria-pressed={paused} onClick={() => setPaused((p) => !p)} />
              <HeaderButton icon={EraserIcon} label={_("Clear")} onClick={() => setEntries([])} />
            </>
          )}
          {source !== "boot" && (
            <>
              <HeaderButton icon={LayersIcon} label={_("Group same messages")} aria-pressed={grouped} onClick={() => setGrouped((g) => !g)} />
              <HeaderButton icon={CopyIcon} label={_("Copy visible")} onClick={copy} />
              <HeaderButton icon={DownloadIcon} label={exported ?? _("Export visible")} onClick={exportLog} />
            </>
          )}
          <HeaderButton icon={WrenchIcon} label={_("DevTools")} onClick={host.openDevtools} />
        </HeaderBar.End>
      </HeaderBar>
      {source === "boot" ? (
        <BootView host={host} refresh={refresh} />
      ) : (
        <>
          <LogToolbar ref={searchRef}>
            <SearchField value={text} onChange={(e) => setText(e.target.value)} placeholder={_("Search")} className="w-48" />
            <Select value={level} onValueChange={setLevel} items={levels}>
              <SelectTrigger size="sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent align="start">
                {levels.map((l) => (
                  <SelectItem key={l.value} value={l.value}>{l.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {source === "journal" ? (
              <Select value={service} onValueChange={setService} items={serviceItems}>
                <SelectTrigger size="sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent align="start" className="max-h-80 overflow-auto">
                  {serviceItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <ChipToggles
                options={DEVLOG_CATEGORIES.map((id) => ({ id, label: _(CATEGORY_LABELS[id]) }))}
                active={categories}
                onToggle={onChip}
              />
            )}
          </LogToolbar>
          {/* A table per source and view, each with its own sort and scroll. */}
          <LogView
            key={`${source}-${grouped}`}
            rows={rows}
            grouped={grouped}
            empty={source === "journal" ? journal.empty : _("Nothing logged yet.")}
          />
        </>
      )}
    </div>
  );
}
