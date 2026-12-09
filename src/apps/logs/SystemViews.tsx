/** The system's own logs: this boot's journal, and what the boot spent its time on. */
import * as React from "react";
import type { LogsHost } from "@/apps/logs/host";
import {
  BOOT_BLAME_COMMAND,
  BOOT_TIME_COMMAND,
  FAILED_UNITS_COMMAND,
  JOURNAL_COMMAND,
  parseBlame,
  parseBootTime,
  parseFailedUnits,
  parseJournal,
} from "@/core/system/journal";
import { _ } from "@/core/util/i18n";
import { LogView } from "@/ui/components/ui/log-view";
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

export function JournalView({ host, query, refresh }: { host: LogsHost; query: string; refresh: number }) {
  const outputs = useCommands(host, JOURNAL, refresh);
  const rows = React.useMemo(() => {
    const needle = query.trim().toLowerCase();
    return parseJournal(outputs?.[0] ?? "")
      .filter((l) => !needle || `${l.source} ${l.message}`.toLowerCase().includes(needle))
      .map((l) => ({
        id: l.id,
        time: new Date(l.ts).toLocaleTimeString(undefined, { hour12: false }),
        level: l.level,
        category: l.source,
        message: l.message,
      }));
  }, [outputs, query]);
  const empty = !outputs
    ? _("Reading…")
    : outputs[0] === null
      ? _("The system journal can only be read on Linux.")
      : _("No warnings since this computer started.");
  return <LogView rows={rows} empty={empty} />;
}

const BOOT = [BOOT_TIME_COMMAND, BOOT_BLAME_COMMAND, FAILED_UNITS_COMMAND];

export function BootView({ host, refresh }: { host: LogsHost; refresh: number }) {
  const outputs = useCommands(host, BOOT, refresh);
  const [time, blame, failed] = outputs ?? [];
  if (!outputs || (!time && !blame)) {
    return (
      <BootEmpty>
        {outputs ? _("Boot times can only be read on Linux, once the system has started.") : _("Reading…")}
      </BootEmpty>
    );
  }
  return (
    <BootChart phases={parseBootTime(time ?? "")} units={parseBlame(blame ?? "")} failed={parseFailedUnits(failed ?? "")} />
  );
}
