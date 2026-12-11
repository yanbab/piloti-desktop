import { describe, expect, it } from "bun:test";
import {
  appUsage,
  carryPss,
  cpuPercent,
  appProcessIds, desktopUsage,
  serviceUsage,
  parseSystemSample,
  remainingUsage,
} from "../../src/core/system/system-stats";

const stat = (pid: number, comm: string, ppid: number, ticks: number, pages: number) =>
  `${pid} (${comm}) S ${ppid} 1 1 0 -1 0 0 0 0 0 ${ticks} 0 0 0 20 0 1 0 100 1000 ${pages} 0`;

const raw = (user: number, idle: number, procs: string[]) =>
  [
    "4096",
    `cpu  ${user} 0 0 ${idle} 0 0 0 0 0 0`,
    "MemTotal:        8000000 kB",
    "MemAvailable:    6000000 kB",
    "SwapTotal:       2000000 kB",
    "SwapFree:        1500000 kB",
    ...procs,
    "",
  ].join("\n");

const before = parseSystemSample(
  raw(100, 900, [stat(10, "term", 1, 10, 256), stat(11, "a (b) c", 10, 5, 256), stat(12, "editor", 10, 0, 512)]),
)!;
const after = parseSystemSample(
  raw(150, 950, [stat(10, "term", 1, 20, 256), stat(11, "a (b) c", 10, 25, 256), stat(12, "editor", 10, 10, 512)]),
)!;

describe("system stats", () => {
  it("parses totals and processes, whatever the command name", () => {
    expect(after.memTotalKb).toBe(8000000);
    expect(after.memAvailableKb).toBe(6000000);
    expect(after.swapTotalKb - after.swapFreeKb).toBe(500000);
    expect(after.processes.get(11)).toEqual({ ppid: 10, name: "a (b) c", ticks: 25, rssKb: 1024 });
  });

  it("gives CPU as a share of the machine", () => {
    expect(cpuPercent(before, after)).toBe(50);
  });

  it("adds children to their app, except another app's process", () => {
    const usage = appUsage(before, after, new Map([["term", [10]], ["editor", [12]], ["gone", [99]]]));
    expect(usage.get("term")).toEqual({ cpu: 30, memMb: 2 });
    expect(usage.get("editor")).toEqual({ cpu: 10, memMb: 2 });
    expect(usage.has("gone")).toBe(false);
  });

  it("adds up what no app owns by name, without a control group", () => {
    expect(serviceUsage(before, after, new Set([10, 11]))).toEqual([{ key: "editor", name: "editor", cpu: 10, memMb: 2 }]);
  });

  it("rejects output without totals", () => {
    expect(parseSystemSample("")).toBeNull();
  });
});

/** A Domicile session as on Linux: 1024 KiB per MiB of memory, `tty2` is 1026. */
function session(ticks: number, extra: string[] = []) {
  const proc = (pid: number, name: string, ppid: number, tty = 1026) =>
    `${pid} (${name}) S ${ppid} 1 1 ${tty} -1 0 0 0 0 0 ${ticks} 0 0 0 20 0 1 0 100 1000 256 0`;
  const cgroup = (pid: number, path: string) => `/proc/${pid}/cgroup:0::${path}`;
  const procs = [
    proc(1, "systemd", 0, 0),
    proc(10, "sh", 1),
    proc(11, "domicile", 10),
    proc(12, "chrome", 11),
    proc(13, "domicile-compos", 11),
    proc(14, "dconf", 13),
    proc(15, "xwayland-satell", 13),
    proc(16, "editor", 13),
    proc(17, "chrome", 13),
    proc(18, "python3", 13),
    proc(19, "make", 18, 34816),
    proc(20, "sh", 13),
    proc(30, "sshd", 1, 0),
  ];
  return parseSystemSample(
    raw(ticks * 20, ticks * 20, [
      "self 20",
      ...procs,
      ...[13, 14, 18, 20].map((pid) => cgroup(pid, "/session.scope")),
      cgroup(12, "/app.slice/app-org.chromium.Chromium-12.scope"),
      cgroup(15, "/app.slice/app-domicile-xwayland-1.scope"),
      cgroup(16, "/app.slice/app-domicile-editor-2.scope"),
      cgroup(17, "/app.slice/app-org.chromium.Chromium-17.scope"),
      ...extra,
    ]),
  )!;
}

describe("an app in a scope of its own", () => {
  const scope = "/user.slice/user@1000.service/app.slice/app-flatpak-org.gnome.Calendar-1.scope";
  const processes = new Map([
    [1, { ppid: 0, name: "bwrap", ticks: 0, rssKb: 1, cgroup: scope }],
    [2, { ppid: 1, name: "gnome-calendar", ticks: 0, rssKb: 1, cgroup: scope }],
    [3, { ppid: 0, name: "xdg-dbus-proxy", ticks: 0, rssKb: 1, cgroup: scope }],
    [4, { ppid: 0, name: "other", ticks: 0, rssKb: 1, cgroup: "/user.slice/session-2.scope" }],
  ]);

  it("includes the sandbox around its window's process", () => {
    const sample = { processes } as unknown as Parameters<typeof appProcessIds>[0];
    const owned = appProcessIds(sample, new Map([["calendar", [2]]]));
    expect(owned.get("calendar")?.sort()).toEqual([1, 2, 3]);
  });
});

describe("desktop usage", () => {
  // Counted: 11 domicile, 12 engine, 13 compositor, 14 dconf, 15 Xwayland, 18 the
  // terminal's bridge, 20 the reader. Not: the launched 16 and 17, the command 19.
  it("is Domicile and its helpers, without what was launched from it", () => {
    const usage = desktopUsage(session(100), session(200), new Map());
    expect(usage?.memMb).toBe(7);
    expect(usage?.cpu).toBeCloseTo((700 / 4000) * 100);
  });

  it("leaves out the apps' processes", () => {
    expect(desktopUsage(session(100), session(200), new Map([["auth", [14]]]))?.memMb).toBe(6);
  });

  it("is unknown outside Domicile", () => {
    const next = session(200);
    next.selfPid = 30;
    expect(desktopUsage(session(100), next, new Map())).toBeNull();
  });

  it("prefers the proportional memory and keeps it between readings", () => {
    const first = session(100, ["/proc/12/smaps_rollup:Pss:                 512 kB"]);
    const second = session(200);
    carryPss(first, second);
    expect(second.processes.get(12)?.pssKb).toBe(512);
    expect(desktopUsage(first, second, new Map())?.memMb).toBe(6.5);
  });

  it("leaves the rest to the system, never below zero", () => {
    const total = { cpu: 50, memMb: 100 };
    expect(remainingUsage(total, [{ cpu: 20, memMb: 30 }, { cpu: 5, memMb: 90 }])).toEqual({
      cpu: 25,
      memMb: 0,
    });
  });
});
