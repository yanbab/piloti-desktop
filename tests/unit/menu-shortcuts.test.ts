import { describe, expect, it } from "bun:test";
import { buildIssueUrl } from "@/shell/menubar/app-help-links";
import { formatMenuShortcut } from "@/core/windows/menu-shortcuts";

describe("menu shortcuts", () => {
  it("formats shortcuts for PC and Mac layouts", () => {
    expect(formatMenuShortcut("⌘1", "pc")).toBe("Super+1");
    expect(formatMenuShortcut("Ctrl+S", "mac")).toBe("⌘S");
  });
});

describe("per-app issue link", () => {
  it("titles the issue after the app, or Piloti Desktop", () => {
    expect(buildIssueUrl("Texts")).toBe(
      "https://github.com/yanbab/piloti-desktop/issues/new?title=Texts%20issue",
    );
    expect(buildIssueUrl("  ")).toContain("title=Piloti%20Desktop%20issue");
  });
});

it("Super and the arrows read the same in menus and in Settings", () => {
  expect(formatMenuShortcut("Meta+Alt+Left", "pc")).toBe("Super+Alt+←");
  expect(formatMenuShortcut("Meta+Alt+Left", "mac")).toBe("⌥⌘←");
});
