import { afterEach, describe, expect, test } from "bun:test";
import {
  beginStartupNotification,
  endStartupNotification,
  getLaunchingApps,
  resetStartupNotifications,
  startupElapsed,
  subscribeLaunchingApps,
  subscribeStartupTimeouts,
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

  test("notifies timeout listeners when a launch expires", async () => {
    const timedOut: string[] = [];
    const off = subscribeStartupTimeouts((id) => timedOut.push(id));
    beginStartupNotification("slow-app", 25);
    await new Promise((r) => setTimeout(r, 60));
    expect(timedOut).toEqual(["slow-app"]);
    expect(getLaunchingApps()).toEqual([]);
    off();
  });

  test("does not fire timeout if ended before expiry", async () => {
    const timedOut: string[] = [];
    const off = subscribeStartupTimeouts((id) => timedOut.push(id));
    beginStartupNotification("fast-app", 40);
    endStartupNotification("fast-app");
    await new Promise((r) => setTimeout(r, 70));
    expect(timedOut).toEqual([]);
    off();
  });
});
