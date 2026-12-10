import { expect, test } from "bun:test";
import { launchedAppId } from "@/core/xdg/gio-launch";

test("reads the app id from a GIO Launched signal", () => {
  const path = "/usr/share/applications/org.gnome.Nautilus.desktop\0";
  expect(launchedAppId([[...new TextEncoder().encode(path)]])).toBe("org.gnome.Nautilus");
  expect(launchedAppId([path])).toBe("org.gnome.Nautilus");
  expect(launchedAppId([[]])).toBeNull();
});
