/** What the boot spent its time on: its phases, then the slowest services. */
import * as React from "react";
import type { BootPhaseName, KernelGap } from "@/core/system/journal";
import { _ } from "@/core/util/i18n";
import { StackedBar, StackedBarLegend, type StackedBarTone } from "@/ui/components/ui/stacked-bar";

const PHASES: Record<BootPhaseName, { label: string; tone: StackedBarTone }> = {
  firmware: { label: "Firmware", tone: "faint" },
  loader: { label: "Boot loader", tone: "soft" },
  kernel: { label: "Kernel", tone: "warm" },
  initrd: { label: "Initial ramdisk", tone: "warm-soft" },
  userspace: { label: "Services", tone: "primary" },
};

const seconds = (s: number) => `${s < 10 ? s.toFixed(2) : s.toFixed(1)} s`;

export function BootEmpty({ children }: { children: React.ReactNode }) {
  return <p className="p-4 text-ui-body text-ui-label-tertiary">{children}</p>;
}

/** A titled card, the title above it. */
function BootSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-1.5">
      <span className="px-1 text-ui-body font-semibold">{title}</span>
      <div className="flex flex-col gap-1.5 rounded-ui-box bg-ui-group p-4">{children}</div>
    </section>
  );
}

/** A name, a bar as long as its share of the longest, and its time. */
function TimedRow({ name, time, longest }: { name: string; time: number; longest: number }) {
  return (
    <div className="grid grid-cols-[minmax(0,14rem)_1fr_4.5rem] items-center gap-3 text-ui-small">
      <span className="truncate font-mono" title={name}>{name}</span>
      <span className="h-2 rounded-full bg-ui-accent" style={{ width: `${Math.max(1, (time / longest) * 100)}%` }} />
      <span className="text-right tabular-nums text-ui-label-secondary">{seconds(time)}</span>
    </div>
  );
}

export function BootChart({
  phases,
  units,
  failed: broken,
  gaps,
}: {
  phases: readonly { name: BootPhaseName; seconds: number }[];
  units: readonly { unit: string; seconds: number }[];
  failed: readonly string[];
  gaps: readonly KernelGap[];
}) {
  const total = phases.reduce((sum, p) => sum + p.seconds, 0);
  const parts = phases.map((p) => ({ label: _(PHASES[p.name].label), tone: PHASES[p.name].tone, value: p.seconds }));
  const slowest = Math.max(...units.map((u) => u.seconds), 0.001);
  const longestGap = Math.max(...gaps.map((g) => g.seconds), 0.001);
  return (
    <div className="min-h-0 flex-1 overflow-auto p-4 select-text">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
        <section className="flex flex-col gap-2 rounded-ui-box bg-ui-group p-4">
          <div className="flex justify-between text-ui-body font-semibold">
            <span>{_("Startup")}</span>
            <span className="tabular-nums">{seconds(total)}</span>
          </div>
          <StackedBar parts={parts} total={total} format={seconds} className="h-3" />
          <StackedBarLegend parts={parts.map((p) => ({ ...p, label: `${p.label} ${seconds(p.value)}` }))} />
        </section>
        {broken.length > 0 && (
          <section className="flex flex-col gap-1 rounded-ui-box bg-ui-group p-4 text-ui-body">
            <span className="font-semibold text-ui-red">{_("Failed services")}</span>
            {broken.map((unit) => (
              <span key={unit} className="font-mono text-ui-small">{unit}</span>
            ))}
          </section>
        )}
        {gaps.length > 0 && (
          <BootSection title={_("Longest kernel pauses")}>
            {gaps.map((gap) => (
              <TimedRow
                key={gap.at}
                name={`${gap.before} → ${gap.after}`}
                time={gap.seconds}
                longest={longestGap}
              />
            ))}
          </BootSection>
        )}
        <BootSection title={_("Slowest services")}>
          {units.map((u) => (
            <TimedRow key={u.unit} name={u.unit} time={u.seconds} longest={slowest} />
          ))}
        </BootSection>
      </div>
    </div>
  );
}
