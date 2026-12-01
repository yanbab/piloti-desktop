import { afterEach, describe, expect, test } from "bun:test";
import {
  beginStartupNotification,
  endStartupNotification,
  getLaunchingApps,
  resetStartupNotifications,
  startupElapsed,
  subscribeLaunchingApps,
} from "@/core/apps/startup-notification";

afterEach(resetStartupNotifications);

describe("startup notification store", () => {
  test("begins and ends a launch, once per app", () => {
    let changes = 0;
    const off = subscribeLaunchingApps(() => changes++);
    beginStartupNotification("gimp");
    beginStartupNotification("gimp");
    expect(getLaunchingApps()).toEqual(["gimp"]);
    expect(changes).toBe(1);
    expect(startupElapsed("gimp")).not.toBeNull();
    endStartupNotification("gimp");
    expect(getLaunchingApps()).toEqual([]);
    expect(startupElapsed("gimp")).toBeNull();
    expect(changes).toBe(2);
    off();
  });

  test("keeps the list stable when nothing changes", () => {
    beginStartupNotification("a");
    const before = getLaunchingApps();
    endStartupNotification("unknown");
    expect(getLaunchingApps()).toBe(before);
  });

  test("launches several apps in order", () => {
    beginStartupNotification("a");
    beginStartupNotification("b");
    endStartupNotification("a");
    expect(getLaunchingApps()).toEqual(["b"]);
  });
});
