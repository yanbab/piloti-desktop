import { describe, expect, test } from "bun:test";
import { formatFileSize } from "@/core/files/file-size";

describe("formatFileSize", () => {
  test("bytes, then decimal units", () => {
    expect(formatFileSize(512, "en")).toBe("512 bytes");
    expect(formatFileSize(1_300_000, "en")).toBe("1.3 MB");
    expect(formatFileSize(25_000, "en")).toBe("25 kB");
    expect(formatFileSize(1_300_000, "fr")).toBe("1,3 MB");
  });
});
