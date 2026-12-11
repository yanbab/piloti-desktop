/**
 * CPU and memory from `/proc`, for System. One `sh` per sample reads
 * the machine totals and every process, so a sample is a single subprocess.
 * The figures are computed in `core/system-stats.ts`.
 */
import { getEngine } from "@/core/ports/engine";
import type { Piloti } from "@/platform/shared/piloti";
import { parseSystemSample, type SystemSample } from "@/core/system/system-stats";

const SAMPLE_SCRIPT = [
  "echo \"self $$\"",
  "getconf PAGESIZE",
  "head -n 1 /proc/stat",
  "grep -E '^(MemTotal|MemAvailable|MemFree|Buffers|Cached|Shmem|SReclaimable|Zswap|Zswapped|SwapTotal|SwapFree):' /proc/meminfo",
  // Zram, when there is some: a line per device, in bytes.
  "for f in /sys/block/zram*/mm_stat; do [ -r \"$f\" ] && echo \"zram $(cat \"$f\")\"; done",
  "for f in /sys/block/zram*/disksize; do [ -r \"$f\" ] && echo \"zramdisk $(cat \"$f\")\"; done",
  // Processes come and go while `cat` runs: missing ones are not an error.
  "cat /proc/[0-9]*/stat 2>/dev/null",
  "grep -sH '^0::' /proc/[0-9]*/cgroup",
  // How long each group's processes waited for a CPU.
  "cat /proc/[0-9]*/cgroup 2>/dev/null | sed -n 's/^0:://p' | sort -u | while IFS= read -r g; do read -r some < \"/sys/fs/cgroup$g/cpu.pressure\" 2>/dev/null && printf 'psi %s %s\\n' \"$some\" \"$g\"; done",
  // The kernel walks each process's pages for this: only when asked (`$1`).
  "[ -z \"$1\" ] || grep -sH '^Pss:' /proc/[0-9]*/smaps_rollup",
  "true",
].join("; ");

export interface SampleOptions {
  /** Also read each process's proportional memory. */
  pss?: boolean;
}

/** The same text, file by file, where there is no `sh` (the browser demo). */
export async function readProcFiles(piloti: Pick<SampleHost, "vfs">): Promise<string> {
  const read = async (path: string) => (await piloti.vfs.readText(path)) ?? "";
  const stat = await read("/proc/stat");
  const pids = ((await piloti.vfs.list("/proc")) ?? []).filter((e) => /^\d+$/.test(e.name));
  const processes = await Promise.all(pids.map((e) => read(`${e.path}/stat`)));
  const zram = [
    `zram ${(await read("/sys/block/zram0/mm_stat")).trim()}`,
    `zramdisk ${(await read("/sys/block/zram0/disksize")).trim()}`,
  ].filter((line) => /\d/.test(line));
  return ["4096", stat, await read("/proc/meminfo"), ...zram, ...processes].join("\n");
}

/** What reading a sample takes: the shell's `piloti`, or an app module's host. */
export interface SampleHost {
  vfs: Pick<Piloti["vfs"], "readText" | "list">;
  processes: Pick<Piloti["processes"], "run">;
}

export async function readSystemSample(
  piloti: SampleHost,
  { pss = false }: SampleOptions = {},
): Promise<SystemSample | null> {
  try {
    // On Linux one `sh` reads it all: a call per process would be costly.
    if (!getEngine().capabilities.systemServices) return parseSystemSample(await readProcFiles(piloti));
    const argv = ["sh", "-c", SAMPLE_SCRIPT, "sh", pss ? "pss" : ""];
    const res = await piloti.processes.run(argv, { env: { LC_ALL: "C" } });
    return res.match({ Ok: (ran) => parseSystemSample(ran.stdout), Err: () => null });
  } catch {
    return null;
  }
}
