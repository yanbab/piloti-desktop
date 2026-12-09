import { describe, expect, test } from "bun:test";
import { parseStorageUsage } from "@/core/system/storage-usage";

describe("parseStorageUsage", () => {
  test("counts each byte once and puts the rest in Other", () => {
    const usage = parseStorageUsage("size 1000\nused 600\npackages 100\nhome 300\ntrash 20\ncache 30\nappData 50\nuserFlatpak 10\nflatpak 40");
    expect(usage?.categories).toEqual({ documents: 190, packages: 100, flatpak: 50, appData: 50, cache: 30, trash: 20, other: 160 });
  });
  test("never counts more than is used", () => {
    expect(parseStorageUsage("size 100\nused 50\npackages 80")?.categories).toEqual({ packages: 50 });
  });
  test("needs the disk's totals", () => {
    expect(parseStorageUsage("packages 80")).toBeNull();
  });
});
