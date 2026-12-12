import { describe, expect, it } from "bun:test";
import {
  cleanFlatpakOutputLine,
  formatFlatpakStatusMessage,
  isFlatpakTableLine,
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

  it("counts the steps done before this one's percentage", () => {
    expect(parseFlatpakProgress("Installing 2/3… ██████ 50% 2.1 MB/s")).toBe(50);
    expect(parseFlatpakProgress("Installing 3/3… 100%")).toBe(100);
  });

  it("keeps the table of downloads out of the status", () => {
    expect(isFlatpakTableLine("        ID                             Branch Op Remote  Download")).toBe(true);
    expect(isFlatpakTableLine(" 1. [✓] org.gtk.Gtk3theme.Breeze 3.22 i flathub 114,6 Ko / 192,5 Ko")).toBe(true);
    expect(isFlatpakTableLine("Installing 2/3… 40%")).toBe(false);
  });

  it("drops a bar that has just started", () => {
    expect(formatFlatpakStatusMessage("Installing 1/3… ▎ 2% 1 MB/s")).toBe("Installing 1/3… 2% 1 MB/s");
  });

  it("formats status lines without ASCII progress bar noise", () => {
    expect(formatFlatpakStatusMessage("Fetching [██████░░░░] 60% 8.2 MB/s")).toBe(
      "Fetching 60% 8.2 MB/s",
    );
    expect(formatFlatpakStatusMessage("  Installing 2/3 [=====>---]  ")).toBe("Installing 2/3");
  });
});

