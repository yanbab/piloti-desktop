/**
 * The computer's date, time and time zone, through systemd's `timedatectl`. It
 * asks for an administrator's password itself (polkit, so Piloti's own prompt).
 * The demo shifts the desktop's clock instead (`core/system/clock.ts`).
 */
import { clockNow, clockShift, refreshClocks } from "@/core/system/clock";
import { parseDateTimeState, type DateTimeState } from "@/core/system/time-zones";
import { getEngine } from "@/core/ports/engine";
import type { Piloti } from "@/core/ports/piloti";

type Runner = { processes: Pick<Piloti["processes"], "run"> };

const engineTimeZone = () => new Intl.DateTimeFormat().resolvedOptions().timeZone;
const onLinux = () => getEngine().capabilities.systemServices;

let demoAutomatic = true;

export async function readDateTimeState(piloti: Runner): Promise<DateTimeState | null> {
  if (!onLinux()) {
    return {
      timeZone: clockShift().timeZone ?? engineTimeZone(),
      automatic: demoAutomatic,
      canBeAutomatic: true,
      synchronized: demoAutomatic,
    };
  }
  const res = await piloti.processes.run(["timedatectl", "show"]);
  return res.match({ Ok: (ran) => parseDateTimeState(ran.stdout ?? ""), Err: () => null });
}

/** The zones the system has: the engine also lists old names it may lack (Debian's `tzdata-legacy`). */
export async function listTimeZones(piloti: Runner): Promise<string[]> {
  if (!onLinux()) return [...Intl.supportedValuesOf("timeZone"), "UTC"];
  const res = await piloti.processes.run(["timedatectl", "list-timezones", "--no-pager"]);
  return res.match({
    Ok: (ran) => (ran.stdout ?? "").split("\n").map((line) => line.trim()).filter(Boolean),
    Err: () => [],
  });
}

/** Runs `timedatectl`; `null`, or why it failed. */
async function change(piloti: Runner, ...args: string[]): Promise<string | null> {
  const res = await piloti.processes.run(["timedatectl", ...args]);
  return res.match({
    Ok: (ran) => (ran.code === 0 ? null : (ran.stderr || ran.stdout || `timedatectl: ${ran.code}`).trim()),
    Err: (error) => error.message || "timedatectl",
  });
}

/** How long the engine is given to notice that the system's time zone changed. */
const ENGINE_FOLLOWS_MS = 2000;

export async function setTimeZone(piloti: Runner, timeZone: string): Promise<string | null> {
  if (!onLinux()) {
    refreshClocks({ ...clockShift(), timeZone });
    return null;
  }
  const error = await change(piloti, "set-timezone", timeZone);
  if (error) return error;
  // Right at once, then the engine's own zone again, so a later change made elsewhere shows.
  refreshClocks({ ...clockShift(), timeZone });
  setTimeout(() => {
    const followed = new Intl.DateTimeFormat("en", { timeZone }).resolvedOptions().timeZone === engineTimeZone();
    if (followed && clockShift().timeZone === timeZone) refreshClocks({ ...clockShift(), timeZone: undefined });
  }, ENGINE_FOLLOWS_MS);
  return null;
}

export async function setAutomaticTime(piloti: Runner, on: boolean): Promise<string | null> {
  if (!onLinux()) {
    demoAutomatic = on;
    if (on) refreshClocks({ ...clockShift(), offsetMs: 0 });
    return null;
  }
  const error = await change(piloti, "set-ntp", String(on));
  if (!error) refreshClocks();
  return error;
}

/** Sets the clock; `when` is `2026-12-12 14:05:00` in the system's zone, `shown` what it showed. */
export async function setSystemTime(piloti: Runner, when: string, shown: string): Promise<string | null> {
  if (!onLinux()) {
    const asUtc = (text: string) => Date.parse(`${text.replace(" ", "T")}Z`);
    const seconds = clockNow().getTime() % 60_000;
    refreshClocks({ ...clockShift(), offsetMs: clockShift().offsetMs + asUtc(when) - asUtc(shown) - seconds });
    return null;
  }
  const error = await change(piloti, "set-time", when);
  if (!error) refreshClocks();
  return error;
}
