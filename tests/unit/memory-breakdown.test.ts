import { describe, expect, it } from "bun:test";
import { compressionRatio, memoryBreakdown } from "../../src/core/system/memory-breakdown";
import { parseSystemSample } from "../../src/core/system/system-stats";

const sample = (lines: string[]) =>
  parseSystemSample(["4096", "cpu  1 0 0 9 0 0 0 0 0 0", ...lines, ""].join("\n"))!;

const MEMINFO = [
  "MemTotal:        8192000 kB",
  "MemFree:         1024000 kB",
  "MemAvailable:    4096000 kB",
  "Buffers:          100000 kB",
  "Cached:          2000000 kB",
  "Shmem:            500000 kB",
  "SReclaimable:     200000 kB",
  "SwapTotal:       4096000 kB",
  "SwapFree:        2048000 kB",
];

describe("memoryBreakdown", () => {
  it("splits RAM into parts that add up to the total", () => {
    const b = memoryBreakdown(sample([...MEMINFO, "Zswap:  204800 kB", "Zswapped:  614400 kB"]));
    const sum = b.appsMb + b.sharedMb + b.compressedMb + b.cacheMb + b.freeMb;
    expect(sum).toBeCloseTo(b.totalMb, 5);
    expect(b.compressedMb).toBeCloseTo(200, 5);
    expect(b.sharedMb).toBeCloseTo(500000 / 1024, 5);
    expect(b.usedMb).toBeCloseTo(4000, 0);
  });

  it("reads zram devices and splits swap by where it went", () => {
    const b = memoryBreakdown(
      sample([
        ...MEMINFO,
        "Zswap:  102400 kB",
        "Zswapped:  409600 kB",
        // 1 GiB stored, 256 MiB compressed, 300 MiB of RAM, in bytes.
        "zram 1073741824 268435456 314572800 0 0 0 0 0",
        "zramdisk 2147483648",
      ]),
    );
    const swap = b.swap!;
    expect(swap.zramMb).toBeCloseTo(1024, 5);
    expect(swap.zramRamMb).toBeCloseTo(300, 5);
    expect(swap.zswapMb).toBeCloseTo(400, 5);
    expect(swap.diskMb).toBeCloseTo(2000 - 1024 - 400, 0);
    expect(swap.diskMb + swap.zramMb + swap.zswapMb).toBeCloseTo(swap.usedMb, 5);
    expect(compressionRatio(swap.zramMb, swap.zramRamMb)).toBeCloseTo(1024 / 300, 5);
  });

  it("adds several zram devices", () => {
    const s = sample([
      ...MEMINFO,
      "zram 1048576 524288 524288 0",
      "zram 2097152 524288 524288 0",
      "zramdisk 1073741824",
    ]);
    expect(s.mem?.zramOrigKb).toBe(3072);
    expect(s.mem?.zramUsedKb).toBe(1024);
    expect(s.mem?.zramDiskKb).toBe(1048576);
  });

  it("works without zram, zswap or swap", () => {
    const b = memoryBreakdown(sample(MEMINFO.slice(0, 7)));
    expect(b.compressedMb).toBe(0);
    expect(b.swap).toBeNull();
    expect(compressionRatio(0, 0)).toBe(0);
  });

  it("never lets a compressed pool exceed what is used", () => {
    const b = memoryBreakdown(sample([...MEMINFO, "Zswap: 99999999 kB"]));
    expect(b.appsMb).toBeGreaterThanOrEqual(0);
    expect(b.compressedMb).toBeCloseTo(b.usedMb, 5);
  });
});
