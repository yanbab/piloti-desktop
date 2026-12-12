/** Applications as a Domicile app module, once `$HOME` is known (`main.tsx`). */
import { DomicileProvider } from "@domicile-desktop/react/domicile-provider";
import type { AppMain } from "@domicile-desktop/sdk/app";
import type { AppDomicile } from "@domicile-desktop/sdk/desktop/app-desktop";
import { ApplicationsApp } from "@/apps/applications/ApplicationsApp";
import { createStandaloneApplicationsHost } from "@/apps/applications/standalone-host";
import { mountModuleApp } from "@/apps/module-app";
import type { Vfs } from "@/core/ports/vfs";
import { PilotiQueryProvider } from "@/platform/shared/query-client";

/** Expose the module's VFS to components via `usePiloti().vfs`. */
function withModuleVfs(domicile: AppDomicile, vfs: Vfs) {
  return new Proxy(domicile, {
    get: (target, key) => (key === "vfs" ? vfs : Reflect.get(target, key, target)),
    has: (target, key) => key === "vfs" || key === "windows" || Reflect.has(target, key),
  });
}

export const start: AppMain = (root, domicile) =>
  mountModuleApp(
    { appId: "applications", title: "App Market", decorations: "host" },
    async (module) => {
      const payload = await module.takeOpenFile();
      const { host: app, files, desktop, instance, calls } = module;
      const piloti = withModuleVfs(domicile, app.vfs);
      const host = createStandaloneApplicationsHost({
        desktop: { current: desktop.current },
        apps: app.apps,
        iconFiles: files,
        launch: (appId, openPayload) =>
          app.apps.launch(appId, openPayload ? { payload: openPayload } : undefined),
        notify: (note) => void calls.notify({ appName: "App Market", ...note }),
        setBadgeCount: (count) => void calls.apps.setBadgeCount("applications", count),
        setProgress: (progress) =>
          void calls.apps.setProgress("applications", progress === undefined ? -1 : progress),
      });
      // Links sent while the window is open.
      module.watchDir(".cache/piloti", () => {
        void module.takeOpenFile().then((link) => {
          if (!link) return;
          window.dispatchEvent(
            new CustomEvent("piloti:app-action", {
              detail: { windowId: instance, actionId: `piloti:open-path:${link}` },
            }),
          );
        });
      });
      return () => (
        <DomicileProvider domicile={piloti as never}>
          <PilotiQueryProvider>
            <ApplicationsApp
              host={host}
              windowId={instance}
              initialPayload={payload ?? undefined}
            />
          </PilotiQueryProvider>
        </DomicileProvider>
      );
    },
  )(root, domicile);

