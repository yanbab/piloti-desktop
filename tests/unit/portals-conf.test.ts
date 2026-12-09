import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";

describe("portals.conf", () => {
  it("prefers Domicile, then GTK, for the Piloti session", () => {
    const text = readFileSync("data/files/usr/share/xdg-desktop-portal/piloti-portals.conf", "utf8");
    expect(text).toContain("[preferred]");
    expect(text).toMatch(/^default=domicile;gtk$/m);
  });
});
