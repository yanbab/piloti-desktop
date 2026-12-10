import * as React from "react";
import { ColumnTable } from "@/ui/components/ui/column-table";
import { _ } from "@/core/util/i18n";
import { getRenderCounts, resetRenderCounts } from "@/core/util/render-stats";
import { clearStalls, getStalls } from "@/core/util/stall-monitor";
import { vfsInspector, type WebVfsPerfStats } from "@/core/ports/vfs-inspector";

/** Component renders, and the demo's VFS persistence counters (writes, coalesced flushes, listener fan-out). */
export function PerformanceSection() {
  const [stats, setStats] = React.useState<WebVfsPerfStats | undefined>(() => vfsInspector()?.stats());
  const [renders, setRenders] = React.useState(() => getRenderCounts());
  const [stalls, setStalls] = React.useState(() => getStalls());
  React.useEffect(() => {
    const timer = window.setInterval(() => {
      setStats(vfsInspector()?.stats());
      setRenders(getRenderCounts());
      setStalls(getStalls());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);
  const minutes = stats ? Math.max(1 / 60, (Date.now() - stats.startedAt) / 60_000) : 1;
  const avgFlush = stats && stats.flushes > 0 ? stats.totalFlushMs / stats.flushes : 0;
  const delivered = stats ? stats.listenerCalls + stats.listenerSkips : 0;
  const tiles = !stats ? [] : [
    { label: _("VFS writes / min"), value: (stats.writes / minutes).toFixed(1) },
    { label: _("Storage flushes / min"), value: (stats.flushes / minutes).toFixed(1) },
    {
      label: _("Writes per flush"),
      value: stats.flushes > 0 ? (stats.writes / stats.flushes).toFixed(1) : "—",
    },
    { label: _("Last flush"), value: `${stats.lastFlushMs.toFixed(1)} ms` },
    { label: _("Average flush"), value: `${avgFlush.toFixed(1)} ms` },
    { label: _("VFS JSON size"), value: `${(stats.lastJsonChars / 1024).toFixed(0)} KB` },
    { label: _("Listener wake-ups"), value: stats.listenerCalls },
    {
      label: _("Skipped by path filter"),
      value: delivered > 0 ? `${stats.listenerSkips} (${Math.round((stats.listenerSkips / delivered) * 100)}%)` : "0",
    },
    { label: _("Reloads from other windows"), value: stats.reloads },
  ];
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <span className="text-ui-body text-ui-label-secondary">
          {stats && _("Since %s", new Date(stats.startedAt).toLocaleTimeString())}
        </span>
        <button
          type="button"
          onClick={() => {
            vfsInspector()?.resetStats();
            resetRenderCounts();
            clearStalls();
            setStalls([]);
            setStats(vfsInspector()?.stats());
            setRenders(getRenderCounts());
          }}
          className="rounded-ui-control bg-black/6 px-2.5 py-1 text-ui-small font-medium text-ui-label hover-fill:bg-black/10 dark:bg-white/10 dark:hover-fill:bg-white/15"
        >
          {_("Reset")}
        </button>
      </div>
      {tiles.length > 0 && <ColumnTable rows={tiles.map((t) => [t.label, t.value])} />}
      <ColumnTable
        title={_("Main thread stalls")}
        empty={_("None")}
        head={[_("At"), _("Duration"), _("Details")]}
        rows={[...stalls].reverse().map((s) => [
          `${(s.at / 1000).toFixed(1)} s`,
          `${Math.round(s.duration)} ms`,
          [
            s.kind === "frame"
              ? `script ${Math.round(s.script)}, layout ${Math.round(s.layout)}, ${s.source ?? "no script (rendering)"}`
              : "",
            s.cause ? `after ${s.cause}` : "",
            `dom ${s.dom}, windows ${s.windows}`,
          ]
            .filter(Boolean)
            .join(" · "),
        ])}
      />
      <ColumnTable
        title={_("Component renders")}
        empty={_("None")}
        head={[_("Component"), _("Renders")]}
        rows={Object.entries(renders)}
      />
    </div>
  );
}
