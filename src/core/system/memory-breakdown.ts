/**
 * What the Memory card shows: where RAM and swap go, from one sample. Figures
 * in MB. RAM is split in parts that add up to the total: apps and system (real
 * use), shared memory, the compressed pools (what they cost in RAM, not what
 * they hold), cache that can be dropped, and free.
 */
import type { SystemSample } from "@/core/system/system-stats";

export interface MemoryBreakdown {
  totalMb: number;
  /** Total minus what could be given back: the headline figure. */
  usedMb: number;
  /** Used by programs and the kernel; not shared, not compressed. */
  appsMb: number;
  sharedMb: number;
  /** RAM taken by zram and the zswap pool. */
  compressedMb: number;
  cacheMb: number;
  freeMb: number;
  swap: SwapBreakdown | null;
}

export interface SwapBreakdown {
  totalMb: number;
  usedMb: number;
  /** Swapped out to a disk, as it is. */
  diskMb: number;
  /** Swapped out to zram: size as stored, and what it takes in RAM. */
  zramMb: number;
  zramRamMb: number;
  /** Swapped out to zswap's pool: same two figures. */
  zswapMb: number;
  zswapRamMb: number;
}

const mb = (kb: number) => kb / 1024;

/** Stored size over the RAM it takes, or 0 when nothing is compressed. */
export function compressionRatio(storedMb: number, ramMb: number): number {
  return storedMb > 0 && ramMb > 0 ? storedMb / ramMb : 0;
}

export function memoryBreakdown(sample: SystemSample): MemoryBreakdown {
  const { memTotalKb, memAvailableKb, swapTotalKb, swapFreeKb, mem } = sample;
  const usedKb = Math.max(0, memTotalKb - memAvailableKb);
  const zramRamKb = mem?.zramUsedKb ?? 0;
  const zswapRamKb = mem?.zswapKb ?? 0;
  // Without the finer figures (an old sample) all of it is "apps and system".
  const compressedKb = Math.min(usedKb, zramRamKb + zswapRamKb);
  const sharedKb = Math.min(usedKb - compressedKb, mem?.shmemKb ?? 0);
  const appsKb = usedKb - compressedKb - sharedKb;
  const freeKb = Math.min(mem?.freeKb ?? 0, memTotalKb - usedKb);
  const cacheKb = Math.max(0, memTotalKb - usedKb - freeKb);

  let swap: SwapBreakdown | null = null;
  if (swapTotalKb > 0) {
    const swapUsedKb = Math.max(0, swapTotalKb - swapFreeKb);
    const zramKb = Math.min(swapUsedKb, mem?.zramOrigKb ?? 0);
    const zswapKb = Math.min(swapUsedKb - zramKb, mem?.zswappedKb ?? 0);
    swap = {
      totalMb: mb(swapTotalKb),
      usedMb: mb(swapUsedKb),
      diskMb: mb(swapUsedKb - zramKb - zswapKb),
      zramMb: mb(zramKb),
      zramRamMb: mb(zramRamKb),
      zswapMb: mb(zswapKb),
      zswapRamMb: mb(zswapRamKb),
    };
  }

  return {
    totalMb: mb(memTotalKb),
    usedMb: mb(usedKb),
    appsMb: mb(appsKb),
    sharedMb: mb(sharedKb),
    compressedMb: mb(compressedKb),
    cacheMb: mb(cacheKb),
    freeMb: mb(freeKb),
    swap,
  };
}
