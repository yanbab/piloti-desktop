/** The App Store as a Domicile app module, once `$HOME` is known (`main.tsx`). */
import { DomicileProvider } from "@domicile-desktop/react/domicile-provider";
import type { AppMain } from "@domicile-desktop/sdk/app";
import type { AppDomicile } from "@domicile-desktop/sdk/desktop/app-desktop";
import * as React from "react";
import { hostFiles } from "@/core/files/host-files";
import type { Vfs } from "@/core/ports/vfs";
import { loadWebAppsFromDesktopEntries } from "@/platform/shared/web-apps-store";
import { loadAppCatalog } from "@/platform/shared/app-catalog";
import { PilotiQueryProvider } from "@/platform/shared/query-client";
import { AppStoreApp } from "@/ui/apps/app-store/AppStoreApp";
import { createStandaloneStoreHost } from "@/ui/apps/app-store/standalone-host";
import { mountModuleApp } from "@/ui/apps/module-app";

/** What the App Store's code reads as `piloti`: this module's Domicile and its VFS. */
function withModuleVfs(domicile: AppDomicile, vfs: Vfs) {
  return new Proxy(domicile, {
    get: (target, key) => (key === "vfs" ? vfs : Reflect.get(target, key, target)),
    has: (target, key) => key === "vfs" || key === "windows" || Reflect.has(target, key),
  });
}

export const start: AppMain = (root, domicile) =>
  mountModuleApp({ appId: "app-store", title: "App Store", decorations: "host" }, async (module) => {
    const payload = await module.takeOpenFile();
    const { host: app, files, desktop, instance } = module;
    const piloti = withModuleVfs(domicile, app.vfs);
    // The Store lists the built-in apps, which the shell reads at its start.
    await loadAppCatalog(piloti as never);
    const host = createStandaloneStoreHost({
      desktop: {
        current: desktop.current,
        watch: desktop.watch,
        update: (patch) => {
          if (!desktop.update(patch)) console.warn("[piloti] settings: no dconf, nothing changed");
        },
      },
      apps: app.apps,
      iconFiles: files,
      pluginFiles: hostFiles(domicile),
      loadWebApps: () => loadWebAppsFromDesktopEntries(piloti as never),
      launch: (appId, payload) => module.request({ do: "launch", appId, ...(payload ? { payload } : null) }),
      notify: app.notify,
    });
    return () => (
      <DomicileProvider domicile={piloti as never}>
        <PilotiQueryProvider>
          <AppStoreApp host={host} windowId={instance} initialPayload={payload ?? undefined} />
        </PilotiQueryProvider>
      </DomicileProvider>
    );
  })(root, domicile);
