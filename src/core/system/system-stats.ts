/**
 * CPU and memory figures from `/proc` text: parsing and the differences between
 * two samples. Reading it is `engine-native/system-stats.ts`.
 */
export interface ProcessSample {
  ppid: number;
  name: string;
  /** utime + stime, in clock ticks. */
  ticks: number;
  rssKb: number;
  /** Controlling terminal, when there is one. */
  tty?: number;
  /** Control group (v2). */
  cgroup?: string;
  /** Resident memory with shared pages split between their users; not in every sample. */
  pssKb?: number;
}

export interface SystemSample {
  cpuTotal: number;
  cpuIdle: number;
  memTotalKb: number;
  memAvailableKb: number;
  /** Zero without swap space. */
  swapTotalKb: number;
  swapFreeKb: number;
  /** Finer `/proc/meminfo` figures and compressed memory; absent in older samples. */
  mem?: MemoryDetail;
  processes: Map<number, ProcessSample>;
  /** Per control group, the share of the last 10 s its processes waited for a CPU, 0 to 100. */
  cpuWait?: Map<string, number>;
  /** The process that read the sample: a descendant of the desktop it runs in. */
  selfPid?: number;
}

/** More of `/proc/meminfo`, plus zram (`/sys/block/zram*`), all in kB. */
export interface MemoryDetail {
  freeKb: number;
  buffersKb: number;
  cachedKb: number;
  /** Shared memory (tmpfs, shm); already inside `cachedKb`. */
  shmemKb: number;
  reclaimableKb: number;
  /** Zswap: size of its compressed pool in RAM, and what it holds uncompressed. */
  zswapKb: number;
  zswappedKb: number;
  /** Zram devices added up: size of the disks, data stored, RAM they take. */
  zramDiskKb: number;
  zramOrigKb: number;
  zramUsedKb: number;
}

export interface ProcessUsage {
  /** Share of the whole machine, 0 to 100. */
  cpu: number;
  memMb: number;
}

export function parseSystemSample(raw: string): SystemSample | null {
  let pageKb = 4;
  let cpuTotal = 0;
  let cpuIdle = 0;
  let memTotalKb = 0;
  let memAvailableKb = 0;
  let swapTotalKb = 0;
  let swapFreeKb = 0;
  const meminfo: Record<string, number> = {};
  const zram = { disk: 0, orig: 0, used: 0, seen: false };
  const processes = new Map<number, ProcessSample>();
  const stats: string[] = [];
  const cgroups: [number, string][] = [];
  const pss: [number, number][] = [];
  let selfPid: number | undefined;
  const cpuWait = new Map<string, number>();

  for (const line of raw.split("\n")) {
    if (/^\d+$/.test(line)) {
      pageKb = Number(line) / 1024;
    } else if (line.startsWith("cpu ")) {
      // user nice system idle iowait irq softirq steal; guest time is already in user.
      const ticks = line.trim().split(/\s+/).slice(1, 9).map(Number);
      cpuTotal = ticks.reduce((sum, n) => sum + n, 0);
      cpuIdle = (ticks[3] ?? 0) + (ticks[4] ?? 0);
    } else if (line.startsWith("MemTotal:")) {
      memTotalKb = Number(line.split(/\s+/)[1]);
    } else if (line.startsWith("MemAvailable:")) {
      memAvailableKb = Number(line.split(/\s+/)[1]);
    } else if (line.startsWith("SwapTotal:")) {
      swapTotalKb = Number(line.split(/\s+/)[1]);
    } else if (line.startsWith("SwapFree:")) {
      swapFreeKb = Number(line.split(/\s+/)[1]);
    } else if (/^(MemFree|Buffers|Cached|Shmem|SReclaimable|Zswap|Zswapped):/.test(line)) {
      meminfo[line.slice(0, line.indexOf(":"))] = Number(line.split(/\s+/)[1]);
    } else if (line.startsWith("zramdisk ")) {
      zram.disk += Number(line.slice(9)) / 1024;
      zram.seen = true;
    } else if (line.startsWith("zram ")) {
      // mm_stat, in bytes: orig_data_size compr_data_size mem_used_total …
      const [orig = 0, , used = 0] = line.slice(5).trim().split(/\s+/).map(Number);
      zram.orig += orig / 1024;
      zram.used += used / 1024;
      zram.seen = true;
    } else if (/^\d+ \(/.test(line)) {
      stats.push(line);
    } else if (line.startsWith("psi ")) {
      // `psi some avg10=… avg60=… avg300=… total=… <cgroup>`
      const found = /^psi some avg10=([\d.]+) \S+ \S+ \S+ (.*)$/.exec(line);
      if (found) cpuWait.set(found[2]!, Number(found[1]));
    } else if (line.startsWith("self ")) {
      selfPid = Number(line.slice(5));
    } else if (line.startsWith("/proc/")) {
      // `grep -H` lines: `/proc/<pid>/cgroup:0::<path>`, `/proc/<pid>/smaps_rollup:Pss: <kB> kB`.
      const found = /^\/proc\/(\d+)\/(?:cgroup:0::(.*)|smaps_rollup:Pss:\s+(\d+))/.exec(line);
      if (found?.[2] !== undefined) cgroups.push([Number(found[1]), found[2]]);
      else if (found?.[3] !== undefined) pss.push([Number(found[1]), Number(found[3])]);
    }
  }

  for (const line of stats) {
    // The command name may hold spaces and parentheses: fields start after the last ")".
    const end = line.lastIndexOf(")");
    const fields = line.slice(end + 2).split(" ");
    const tty = Number(fields[4]);
    processes.set(Number.parseInt(line, 10), {
      ppid: Number(fields[1]),
      name: line.slice(line.indexOf("(") + 1, end),
      ticks: Number(fields[11]) + Number(fields[12]),
      rssKb: Number(fields[21]) * pageKb,
      ...(tty ? { tty } : {}),
    });
  }
  for (const [pid, cgroup] of cgroups) {
    const proc = processes.get(pid);
    if (proc) proc.cgroup = cgroup;
  }
  for (const [pid, kb] of pss) {
    const proc = processes.get(pid);
    if (proc) proc.pssKb = kb;
  }

  return cpuTotal > 0 && memTotalKb > 0
    ? {
        cpuTotal,
        cpuIdle,
        memTotalKb,
        memAvailableKb,
        swapTotalKb,
        swapFreeKb,
        mem: {
          freeKb: meminfo.MemFree ?? 0,
          buffersKb: meminfo.Buffers ?? 0,
          cachedKb: meminfo.Cached ?? 0,
          shmemKb: meminfo.Shmem ?? 0,
          reclaimableKb: meminfo.SReclaimable ?? 0,
          zswapKb: meminfo.Zswap ?? 0,
          zswappedKb: meminfo.Zswapped ?? 0,
          zramDiskKb: Math.round(zram.disk),
          zramOrigKb: Math.round(zram.orig),
          zramUsedKb: Math.round(zram.used),
        },
        processes,
        ...(cpuWait.size ? { cpuWait } : {}),
        ...(selfPid ? { selfPid } : {}),
      }
    : null;
}

/** Reading the shared memory split is costly: keeps the last one for samples without it. */
export function carryPss(prev: SystemSample, next: SystemSample): void {
  for (const [pid, proc] of next.processes) {
    const before = prev.processes.get(pid);
    if (proc.pssKb === undefined && before?.name === proc.name) proc.pssKb = before.pssKb;
  }
}

/** Busy share of the machine between two samples, 0 to 100. */
export function cpuPercent(prev: SystemSample, next: SystemSample): number {
  const total = next.cpuTotal - prev.cpuTotal;
  if (total <= 0) return 0;
  return Math.min(100, Math.max(0, (1 - (next.cpuIdle - prev.cpuIdle) / total) * 100));
}

/** A systemd scope made for one launched app. */
const APP_SCOPE = /\/app\.slice\/(?:.*\/)?[^/]*\.scope$/;

function childrenOf(sample: SystemSample): Map<number, number[]> {
  const children = new Map<number, number[]>();
  for (const [pid, { ppid }] of sample.processes) {
    const siblings = children.get(ppid);
    if (siblings) siblings.push(pid);
    else children.set(ppid, [pid]);
  }
  return children;
}

function usageOf(prev: SystemSample, next: SystemSample, pids: Iterable<number>): ProcessUsage {
  const total = next.cpuTotal - prev.cpuTotal;
  let ticks = 0;
  let memKb = 0;
  for (const pid of pids) {
    const proc = next.processes.get(pid)!;
    const before = prev.processes.get(pid)?.ticks ?? proc.ticks;
    ticks += Math.max(0, proc.ticks - before);
    memKb += proc.pssKb ?? proc.rssKb;
  }
  return { cpu: total > 0 ? (ticks / total) * 100 : 0, memMb: memKb / 1024 };
}

/**
 * Each app's processes: those of its windows, all their children, and the rest
 * of the app's own systemd scope (a Flatpak's sandbox sits above it). A child
 * that is another app's process (a program started from a terminal) belongs to
 * that app only. Apps with no live process are left out.
 */
export function appProcessIds(
  sample: SystemSample,
  appPids: ReadonlyMap<string, readonly number[]>,
): Map<string, number[]> {
  const children = childrenOf(sample);
  const roots = new Set(Array.from(appPids.values()).flat());
  const counted = new Set<number>();
  const owned = new Map<string, number[]>();

  for (const [appId, pids] of appPids) {
    const queue = pids.filter((pid) => sample.processes.has(pid));
    const scopes = new Set(
      queue.map((pid) => sample.processes.get(pid)!.cgroup).filter((group) => group && APP_SCOPE.test(group)),
    );
    if (scopes.size > 0) {
      for (const [pid, proc] of sample.processes) {
        if (scopes.has(proc.cgroup) && !roots.has(pid)) queue.push(pid);
      }
    }
    const own: number[] = [];
    for (let pid = queue.pop(); pid !== undefined; pid = queue.pop()) {
      if (counted.has(pid)) continue;
      counted.add(pid);
      own.push(pid);
      queue.push(...(children.get(pid) ?? []).filter((child) => !roots.has(child)));
    }
    if (own.length > 0) owned.set(appId, own);
  }
  return owned;
}

/**
 * What each app uses (see `appProcessIds`). Memory is the proportional size when
 * the sample has it, else the resident size, which counts shared pages once per
 * process.
 */
export function appUsage(
  prev: SystemSample,
  next: SystemSample,
  appPids: ReadonlyMap<string, readonly number[]>,
): Map<string, ProcessUsage> {
  return new Map(Array.from(appProcessIds(next, appPids), ([appId, pids]) => [appId, usageOf(prev, next, pids)]));
}

export interface NamedUsage extends ProcessUsage {
  /** Unique in its list. */
  key: string;
  name: string;
}

/**
 * The CPU group a process is in: `apps` for a launched app's own scope,
 * `session` for the desktop's login session (see `app-scope.ts`).
 */
export type ProcessGroup = "apps" | "session" | "system";

export function processGroup(cgroup: string | undefined): ProcessGroup | undefined {
  if (!cgroup) return undefined;
  if (/\/app\.slice\//.test(cgroup)) return "apps";
  return /\/session-[^/]*\.scope/.test(cgroup) ? "session" : "system";
}

/** These processes added up by name, with how many share it. */
export function usageByName(prev: SystemSample, next: SystemSample, pids: Iterable<number>): NamedUsage[] {
  const groups = new Map<string, number[]>();
  for (const pid of pids) {
    const { name } = next.processes.get(pid)!;
    const group = groups.get(name);
    if (group) group.push(pid);
    else groups.set(name, [pid]);
  }
  return Array.from(groups, ([name, list]) => ({
    key: name,
    name: list.length > 1 ? `${name} × ${list.length}` : name,
    ...usageOf(prev, next, list),
  }));
}

/** Each of these processes on its own. */
export function processDetails(prev: SystemSample, next: SystemSample, pids: readonly number[]): NamedUsage[] {
  return pids.map((pid) => ({
    key: String(pid),
    name: next.processes.get(pid)!.name,
    ...usageOf(prev, next, [pid]),
  }));
}

/**
 * The processes not in `counted`, added up by their systemd service or scope,
 * else by name. Those using nothing (kernel threads) are left out.
 */
export function serviceUsage(prev: SystemSample, next: SystemSample, counted: ReadonlySet<number>): NamedUsage[] {
  const groups = new Map<string, number[]>();
  for (const [pid, proc] of next.processes) {
    if (counted.has(pid)) continue;
    const unit = proc.cgroup
      ?.split("/")
      .reverse()
      .find((part) => /\.(service|scope)$/.test(part));
    const name = unit?.replace(/\.(service|scope)$/, "") ?? proc.name;
    const group = groups.get(name);
    if (group) group.push(pid);
    else groups.set(name, [pid]);
  }
  return Array.from(groups, ([name, pids]) => ({ key: name, name, ...usageOf(prev, next, pids) })).filter(
    (group) => group.memMb >= 1 || group.cpu >= 0.1,
  );
}

// `/proc/<pid>/stat` cuts names at 15 characters.
const LAUNCHER = "domicile";
const COMPOSITOR = "domicile-compos";
const XWAYLAND = "xwayland-satell";

/** Pseudo-terminals have the major numbers 136 to 143. */
const isPseudoTerminal = (tty = 0) => {
  const major = (tty >> 8) & 0xfff;
  return major >= 136 && major <= 143;
};

/** The launcher of the desktop the sample was read in. */
function desktopRoot({ processes, selfPid }: SystemSample): number | undefined {
  // The demo's `/proc` has no reader to start from.
  if (selfPid === undefined) {
    return Array.from(processes).find(([, p]) => p.name === LAUNCHER)?.[0];
  }
  let root: number | undefined;
  const seen = new Set<number>();
  for (let pid = selfPid; processes.has(pid) && !seen.has(pid); pid = processes.get(pid)!.ppid) {
    seen.add(pid);
    if (processes.get(pid)!.name === LAUNCHER) root = pid;
  }
  return root;
}

/**
 * What the desktop itself uses: Domicile, its browser engine (the shell and
 * Piloti's app windows) and their helpers. Left out, with their children:
 * the apps' processes; programs of the compositor that have a control group of
 * their own (launched apps, usually); and commands in a terminal. A program
 * started without one and without a window still counts. `null` outside Domicile.
 */
export function desktopUsage(
  prev: SystemSample,
  next: SystemSample,
  appPids: ReadonlyMap<string, readonly number[]>,
): ProcessUsage | null {
  const own = desktopProcessIds(next, appPids);
  return own && usageOf(prev, next, own);
}

/** The processes `desktopUsage` adds up. */
export function desktopProcessIds(
  next: SystemSample,
  appPids: ReadonlyMap<string, readonly number[]>,
): Set<number> | null {
  const root = desktopRoot(next);
  if (root === undefined) return null;
  const children = childrenOf(next);
  const apps = new Set([...appPids.values(), ...appProcessIds(next, appPids).values()].flat());
  const sessionTty = next.processes.get(root)!.tty;
  const own = new Set<number>();
  const queue = [root];

  for (let pid = queue.pop(); pid !== undefined; pid = queue.pop()) {
    if (own.has(pid) || apps.has(pid)) continue;
    own.add(pid);
    const parent = next.processes.get(pid)!;
    for (const child of children.get(pid) ?? []) {
      const proc = next.processes.get(child)!;
      if (proc.tty !== sessionTty && isPseudoTerminal(proc.tty)) continue;
      const launched =
        parent.name === COMPOSITOR &&
        proc.name !== XWAYLAND &&
        parent.cgroup !== undefined &&
        proc.cgroup !== undefined &&
        proc.cgroup !== parent.cgroup;
      if (!launched) queue.push(child);
    }
  }
  return own;
}

/** What is used and counted in none of `parts`: the rest of the system. */
export function remainingUsage(total: ProcessUsage, parts: Iterable<ProcessUsage>): ProcessUsage {
  let { cpu, memMb } = total;
  for (const part of parts) {
    cpu -= part.cpu;
    memMb -= part.memMb;
  }
  return { cpu: Math.max(0, cpu), memMb: Math.max(0, memMb) };
}
