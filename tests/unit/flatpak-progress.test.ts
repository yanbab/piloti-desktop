import { describe, expect, it } from "bun:test";
import {
  cleanFlatpakOutputLine,
  formatFlatpakStatusMessage,
  parseFlatpakProgress,
  parseFlatpakProgressPercent,
} from "@/platform/native/flatpak";

describe("flatpak progress helpers", () => {
  it("strips ANSI escapes and extra whitespace", () => {
    expect(cleanFlatpakOutputLine("\x1b[32mInstalling\x1b[0m   1/2  org.gnome.Calculator ")).toBe(
      "Installing 1/2 org.gnome.Calculator",
    );
  });

  it("extracts explicit percentages cleanly", () => {
    expect(parseFlatpakProgressPercent("Downloading files: 42% (12.4 MB/s)")).toBe(42);
    expect(parseFlatpakProgressPercent("Looking for matches…")).toBeNull();
  });

  it("derives progress from step fractions and completion messages", () => {
    expect(parseFlatpakProgress("Installing 1/4…")).toBe(13);
    expect(parseFlatpakProgress("Installing 2/4…")).toBe(38);
    expect(parseFlatpakProgress("Updating 3/3…")).toBe(83);
    expect(parseFlatpakProgress("Installation complete.")).toBe(100);
    expect(parseFlatpakProgress("Download [=====>    ] 64%")).toBe(64);
  });

  it("formats status lines without ASCII progress bar noise", () => {
    expect(formatFlatpakStatusMessage("Fetching [██████░░░░] 60% 8.2 MB/s")).toBe(
      "Fetching 60% 8.2 MB/s",
    );
    expect(formatFlatpakStatusMessage("  Installing 2/3 [=====>---]  ")).toBe("Installing 2/3");
  });
});

