import * as React from "react";
import { _ } from "@/core/util/i18n";
import { getRenderCounts, resetRenderCounts } from "@/core/util/render-stats";
import { clearStalls, getStalls } from "@/core/util/stall-monitor";
import { vfsInspector, type WebVfsPerfStats } from "@/core/ports/vfs-inspector";

import { InspectorJsonCard } from "@/apps/console/InspectorJsonCard";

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
    <>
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
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        {tiles.map((stat) => (
          <div
            key={stat.label}
            className="rounded-ui-box bg-ui-group px-3.5 py-2.5"
          >
            <div className="text-ui-small font-medium text-ui-label-secondary">{stat.label}</div>
            <div className="mt-0.5 truncate font-mono text-ui-body font-semibold text-ui-label">
              {stat.value}
            </div>
          </div>
        ))}
      </div>
      <InspectorJsonCard
        title={_("Main thread stalls")}
        data={[...stalls].reverse().map((s) =>
          [
            `${(s.at / 1000).toFixed(1)}s`,
            `${Math.round(s.duration)} ms`,
            s.kind === "frame"
              ? `script ${Math.round(s.script)}, layout ${Math.round(s.layout)}, ${s.source ?? "no script (rendering)"}`
              : "",
            s.cause ? `after ${s.cause}` : "",
            `dom ${s.dom}, windows ${s.windows}`,
          ]
            .filter(Boolean)
            .join(" · "),
        )}
        themeMode={document.documentElement.classList.contains("dark") ? "dark" : "light"}
        count={stalls.length}
      />
      <InspectorJsonCard
        title={_("Component renders")}
        data={renders}
        themeMode={document.documentElement.classList.contains("dark") ? "dark" : "light"}
        count={Object.keys(renders).length}
      />
    </>
  );
}
