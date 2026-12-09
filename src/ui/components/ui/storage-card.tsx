/** The main disk: how full it is, and with what. */
import type { StorageCategory, StorageUsage } from "@/core/system/storage-usage";
import { _ } from "@/core/util/i18n";
import { StackedBar, StackedBarLegend, type StackedBarTone } from "@/ui/components/ui/stacked-bar";

const CATEGORIES: Record<StorageCategory, { label: string; tone: StackedBarTone; note: string }> = {
  documents: { label: "Documents", tone: "red", note: "Your home folder" },
  packages: { label: "System packages", tone: "orange", note: "Programs installed with apt" },
  flatpak: { label: "Flatpak", tone: "yellow", note: "Flatpak apps and runtimes" },
  appData: { label: "App data", tone: "green", note: "Data of Flatpak apps" },
  var: { label: "System data", tone: "teal", note: "Logs, package cache and databases in /var" },
  cache: { label: "Cache", tone: "purple", note: "Can be rebuilt" },
  trash: { label: "Trash", tone: "pink", note: "Deleted files, still on the disk" },
  other: { label: "Other", tone: "gray", note: "Everything else on this disk" },
};

const formatBytes = (bytes: number): string =>
  bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} ${_("GB")}` : `${Math.round(bytes / 1e6)} ${_("MB")}`;

export function StorageCard({ usage, measuring }: { usage: StorageUsage | null; measuring: boolean }) {
  const parts = usage
    ? (Object.keys(CATEGORIES) as StorageCategory[]).map((id) => ({
        label: _(CATEGORIES[id].label),
        value: usage.categories[id] ?? 0,
        tone: CATEGORIES[id].tone,
        note: _(CATEGORIES[id].note),
      }))
    : [];
  return (
    <section data-slot="monitor-widget" aria-label={_("Storage")} className="flex shrink-0 flex-col gap-2 rounded-ui-box bg-ui-group p-3">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-ui-small font-semibold text-ui-label-secondary">{_("Storage")}</h2>
        <span className="truncate text-ui-caption tabular-nums text-ui-label-secondary">
          {usage
            ? `${_("%s of %s", formatBytes(usage.used), formatBytes(usage.size))} · ${_("%s free", formatBytes(usage.size - usage.used))}`
            : measuring ? _("Reading…") : "—"}
        </span>
      </div>
      <StackedBar parts={parts} total={usage?.size ?? 0} format={formatBytes} className="h-3" />
      <StackedBarLegend parts={parts.map((p) => ({ ...p, label: `${p.label} ${formatBytes(p.value)}` }))} />
      {measuring && usage && <span className="text-ui-caption text-ui-label-tertiary">{_("Measuring folders…")}</span>}
    </section>
  );
}
