import { describe, expect, test } from "bun:test";
import { parseFlatpakRuntimes } from "@/platform/native/flatpak";

describe("parseFlatpakRuntimes", () => {
  test("counts the apps of each runtime, most used first", () => {
    const runtimes = [
      "org.freedesktop.Platform.GL.default/x86_64/24.08\tMesa\t\t\t448 MB",
      "org.gnome.Platform/x86_64/47\tGNOME Platform\tShared libraries\t\t1.1 GB",
    ].join("\n");
    const list = parseFlatpakRuntimes(runtimes, "org.gnome.Platform/x86_64/47\norg.gnome.Platform/x86_64/47\n");
    expect(list.map((r) => [r.name, r.apps, r.version, r.size])).toEqual([
      ["GNOME Platform", 2, "47", "1.1 GB"],
      ["Mesa", 0, "24.08", "448 MB"],
    ]);
  });
});
