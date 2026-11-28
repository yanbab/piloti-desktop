import { describe, expect, test } from "bun:test";
import { DEFAULT_SETTINGS, type DesktopSettings } from "@/core/config/desktop-settings";
import { createStandaloneStoreHost, type StandaloneStorePort } from "@/ui/apps/app-store/standalone-host";

function setup() {
  const updates: Partial<DesktopSettings>[] = [];
  const launches: Array<[string, string | undefined]> = [];
  const notes: Array<{ summary: string; body?: string }> = [];
  const port: StandaloneStorePort = {
    desktop: { current: () => DEFAULT_SETTINGS, watch: () => () => undefined, update: (p) => void updates.push(p) },
    apps: { list: async () => [] },
    iconFiles: {} as never,
    pluginFiles: { readDir: async () => ({ match: ({ Err }: { Err: () => unknown }) => Err() }) } as never,
    loadWebApps: async () => [],
    launch: (appId, payload) => void launches.push([appId, payload]),
    notify: (n) => void notes.push(n),
  };
  return { host: createStandaloneStoreHost(port), updates, launches, notes };
}

describe("App Store standalone host", () => {
  test("the web apps it installs stay with it: only the other settings go to the desktop", () => {
    const { host, updates } = setup();
    host.useUpdateSettings()({ installedWebApps: [], fontMonoFamily: "Adwaita Mono" });
    expect(updates).toEqual([{ fontMonoFamily: "Adwaita Mono" }]);
    host.useUpdateSettings()({ installedWebApps: [] });
    expect(updates).toHaveLength(1);
  });

  test("it asks the shell to launch apps and to open pages in the browser", () => {
    const { host, launches } = setup();
    const actions = host.useActions();
    actions.launchApp("settings", { payload: "fonts" });
    actions.openWebUrl("https://example.org/");
    expect(launches).toEqual([
      ["settings", "fonts"],
      ["browser", "https://example.org/"],
    ]);
  });

  test("notifications keep their summary and body", () => {
    const { host, notes } = setup();
    host.useActions().notify({ appName: "App Store", summary: "Installed", body: "Calc" });
    expect(notes).toEqual([{ summary: "Installed", body: "Calc" }]);
  });
});
