/** Reading `journalctl` and `systemd-analyze`: the commands and their output. */

export const JOURNAL_COMMAND = [
  "journalctl", "-b", "-p", "warning", "-n", "3000", "-o", "json", "--no-pager",
  "--output-fields=MESSAGE,PRIORITY,SYSLOG_IDENTIFIER",
] as const;
/** The kernel's own messages (as `dmesg`, which a plain user may not read). */
export const KERNEL_LOG_COMMAND = [
  "journalctl", "-k", "-b", "-o", "json", "--no-pager", "--output-fields=MESSAGE",
] as const;
export const BOOT_TIME_COMMAND = ["env", "LC_ALL=C", "systemd-analyze", "time"] as const;
export const BOOT_BLAME_COMMAND = ["env", "LC_ALL=C", "systemd-analyze", "blame", "--no-pager"] as const;
export const FAILED_UNITS_COMMAND = ["systemctl", "--failed", "--no-legend", "--plain", "--no-pager"] as const;

export interface JournalLine {
  id: number;
  /** Milliseconds since 1970. */
  ts: number;
  level: "warn" | "error";
  source: string;
  message: string;
}

export function parseJournal(out: string): JournalLine[] {
  const lines: JournalLine[] = [];
  for (const raw of out.split("\n")) {
    if (!raw.startsWith("{")) continue;
    try {
      const entry = JSON.parse(raw) as Record<string, unknown>;
      // A message that is not text comes as bytes.
      if (typeof entry.MESSAGE !== "string") continue;
      lines.push({
        id: lines.length + 1,
        ts: Number(entry.__REALTIME_TIMESTAMP) / 1000,
        level: Number(entry.PRIORITY) <= 3 ? "error" : "warn",
        source: String(entry.SYSLOG_IDENTIFIER ?? "kernel"),
        message: entry.MESSAGE,
      });
    } catch {
      // a line cut short
    }
  }
  return lines;
}

/** `1min 2.345s`, `812ms`: in seconds. */
export function parseDuration(text: string): number {
  const units: Record<string, number> = { h: 3600, min: 60, s: 1, ms: 0.001, us: 0.000001 };
  let seconds = 0;
  for (const [, value, unit] of text.matchAll(/([\d.]+)\s*(h|min|ms|us|s)\b/g)) {
    seconds += Number(value) * units[unit!]!;
  }
  return seconds;
}

export type BootPhaseName = "firmware" | "loader" | "kernel" | "initrd" | "userspace";

export function parseBootTime(out: string): { name: BootPhaseName; seconds: number }[] {
  return [...out.matchAll(/((?:[\d.]+(?:h|min|ms|us|s)\s*)+)\((firmware|loader|kernel|initrd|userspace)\)/g)].map(
    ([, time, name]) => ({ name: name as BootPhaseName, seconds: parseDuration(time!) }),
  );
}

export function parseBlame(out: string, count = 15): { unit: string; seconds: number }[] {
  return out
    .split("\n")
    .map((line) => /^\s*(.+?)\s+(\S+\.\w+)\s*$/.exec(line))
    .filter((m): m is RegExpExecArray => m !== null)
    .map((m) => ({ unit: m[2]!, seconds: parseDuration(m[1]!) }))
    .slice(0, count);
}

export const parseFailedUnits = (out: string): string[] =>
  out.split("\n").map((l) => l.trim().split(/\s+/)[0] ?? "").filter(Boolean);

export interface KernelGap {
  /** Seconds since the kernel started, when the silence began. */
  at: number;
  /** How long the kernel logged nothing. */
  seconds: number;
  /** The message before the silence, and the one that ended it. */
  before: string;
  after: string;
}

/** The longest silences of the kernel log while booting: where the time went. */
export function parseKernelGaps(out: string, count = 8, until = 60): KernelGap[] {
  const gaps: KernelGap[] = [];
  let last: { at: number; message: string } | undefined;
  for (const raw of out.split("\n")) {
    if (!raw.startsWith("{")) continue;
    try {
      const entry = JSON.parse(raw) as Record<string, unknown>;
      const at = Number(entry.__MONOTONIC_TIMESTAMP) / 1e6;
      if (typeof entry.MESSAGE !== "string" || !Number.isFinite(at)) continue;
      if (at > until) break;
      if (last && at - last.at >= 0.05) {
        gaps.push({ at: last.at, seconds: at - last.at, before: last.message, after: entry.MESSAGE });
      }
      last = { at, message: entry.MESSAGE };
    } catch {
      // a line cut short
    }
  }
  return gaps.sort((a, b) => b.seconds - a.seconds).slice(0, count);
}
