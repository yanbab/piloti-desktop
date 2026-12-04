import { describe, expect, test } from "bun:test";
import { demoAppModuleUrl, resolveAppModuleByUrl, webViewAppId } from "@/core/data/app-modules";
import { publicWindowKind, windowKind } from "@/core/windows/window-kind";

describe("demo app module URLs and window kinds", () => {
  test("resolveAppModuleByUrl resolves piloti-app:// URLs to APP_MODULES entries", () => {
    const mod = resolveAppModuleByUrl(demoAppModuleUrl("files"));
    expect(mod).toMatchObject({ id: "files", appId: "nautilus" });
    expect(resolveAppModuleByUrl(demoAppModuleUrl("unknown-app"))).toBeUndefined();
  });

  test("windowKind and publicWindowKind classify piloti-app:// browser tabs", () => {
    const url = demoAppModuleUrl("terminal");
    const win = {
      browserWindowId: "1",
      browserUrl: url,
      browserIsApp: true,
    };
    expect(windowKind(win, { compositor: false })).toBe("frame");
    expect(publicWindowKind(win)).toBe("module");
  });

  test("webViewAppId resolves the appId for piloti-app:// tabs", () => {
    expect(
      webViewAppId({
        id: "1",
        url: demoAppModuleUrl("files"),
        isApp: true,
      })
    ).toBe("nautilus");
  });
});

