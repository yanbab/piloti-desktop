import { describe, expect, test } from "bun:test";
import {
  applyLauncherEntryUpdate,
  dropLauncherEntries,
  getQuicklists,
  parseLauncherEntryUpdate,
} from "@/core/xdg/launcher-entry";
import { getXdgAppBadgeCount, getXdgProgress } from "@/core/xdg/xdg-badge-count";

describe("Unity LauncherEntry", () => {
  test("parses an Update signal", () => {
    expect(
      parseLauncherEntryUpdate([
        "application://org.Example.Mail.desktop",
        { count: { signature: "x", value: 3 }, "count-visible": { signature: "b", value: true } },
      ]),
    ).toEqual({ appKey: "org.example.mail", count: 3, countVisible: true });
    expect(parseLauncherEntryUpdate([1, {}])).toBeNull();
  });

  test("keeps what earlier updates said and drops it with the connection", () => {
    applyLauncherEntryUpdate(":1.9", { appKey: "mail", count: 2, countVisible: true });
    applyLauncherEntryUpdate(":1.9", { appKey: "mail", progress: 0.5, progressVisible: true, quicklist: "/menu" });
    expect(getXdgAppBadgeCount("mail")).toBe(2);
    expect(getXdgProgress().mail).toBe(0.5);
    expect(getQuicklists().mail).toEqual({ bus: ":1.9", path: "/menu" });

    dropLauncherEntries(":1.9");
    expect(getXdgAppBadgeCount("mail")).toBe(0);
    expect("mail" in getXdgProgress()).toBe(false);
    expect(getQuicklists().mail).toBeUndefined();
  });
});
