/** The system's own logs: this boot's journal, and what the boot spent its time on. */
import * as React from "react";
import type { LogsHost } from "@/apps/logs/host";
import {
  BOOT_BLAME_COMMAND,
  BOOT_TIME_COMMAND,
  FAILED_UNITS_COMMAND,
  JOURNAL_COMMAND,
  KERNEL_LOG_COMMAND,
  parseBlame,
  parseBootTime,
  parseFailedUnits,
  parseJournal,
  parseKernelGaps,
} from "@/core/system/journal";
import { _ } from "@/core/util/i18n";
import type { LogViewRow } from "@/ui/components/ui/log-view";
import { BootChart, BootEmpty } from "@/ui/components/ui/boot-chart";

/** The output of each command, `null` for one that failed; `undefined` while reading. */
function useCommands(host: LogsHost, commands: readonly (readonly string[])[], refresh: number) {
  const [outputs, setOutputs] = React.useState<(string | null)[]>();
  React.useEffect(() => {
    let live = true;
    void Promise.all(commands.map((argv) => host.run(argv))).then((next) => {
      if (live) setOutputs(next);
    });
    return () => {
      live = false;
    };
  }, [host, commands, refresh]);
  return outputs;
}

const JOURNAL = [JOURNAL_COMMAND];
const NOTHING: readonly (readonly string[])[] = [];

/** This boot's warnings and errors; reads nothing while `active` is false. */
export function useJournal(host: LogsHost, active: boolean, refresh: number): { rows: LogViewRow[]; empty: string } {
  const outputs = useCommands(host, active ? JOURNAL : NOTHING, refresh);
  const rows = React.useMemo(
    () =>
      parseJournal(outputs?.[0] ?? "").map(({ id, ...line }) => ({ ...line, key: String(id) })),
    [outputs],
  );
  const empty = !outputs?.length
    ? _("Reading…")
    : outputs[0] === null
      ? _("The system journal can only be read on Linux.")
      : _("No warnings since this computer started.");
  return { rows, empty };
}

const BOOT = [BOOT_TIME_COMMAND, BOOT_BLAME_COMMAND, FAILED_UNITS_COMMAND, KERNEL_LOG_COMMAND];

/** A boot's times do not change: once read, they are kept while the window lives. */
const bootRead = new WeakMap<LogsHost, (string | null)[]>();

export function BootView({ host }: { host: LogsHost }) {
  const kept = bootRead.get(host);
  const read = useCommands(host, kept ? NOTHING : BOOT, 0);
  // Not kept until systemd has the times: it may still be starting.
  if (read?.[0] && read[1]) bootRead.set(host, read);
  const outputs = kept ?? read;
  const [time, blame, failed, kernel] = outputs ?? [];
  if (!outputs || (!time && !blame)) {
    return (
      <BootEmpty>
        {outputs ? _("Boot times can only be read on Linux, once the system has started.") : _("Reading…")}
      </BootEmpty>
    );
  }
  return (
    <BootChart
      phases={parseBootTime(time ?? "")}
      units={parseBlame(blame ?? "")}
      failed={parseFailedUnits(failed ?? "")}
      gaps={parseKernelGaps(kernel ?? "")}
    />
  );
}
