/** Folders as a Domicile app module, once `$HOME` is known (`main.tsx`). */
import { DomicileProvider } from "@domicile-desktop/react/domicile-provider";
import type { AppMain } from "@domicile-desktop/sdk/app";
import type { AppDomicile } from "@domicile-desktop/sdk/desktop/app-desktop";
import { WEB_VFS_HOME } from "@/core/files/vfs-paths";
import type { Vfs } from "@/core/ports/vfs";
import { PilotiQueryProvider, queryClient } from "@/platform/shared/query-client";
import { prefetchVfsList } from "@/ui/hooks/use-vfs";
import { GivenPath } from "@/apps/files/GivenPath";
import { startFolder } from "@/apps/files/start-folder";
import { watchDocumentFocus } from "@/apps/document-focus";
import { FilesApp } from "@/apps/files/FilesApp";
import { createStandaloneFilesHost, StandaloneFilesProvider } from "@/apps/files/standalone-host";
import { mountModuleApp } from "@/apps/module-app";

/**
 * What Folders' code reads as `piloti`: this module's Domicile and its VFS.
 * `usePiloti()` wants a shell's desktop, which Domicile knows by its `windows`:
 * a module has none, so they read as `undefined` (Folders asks the shell).
 */
function withModuleVfs(domicile: AppDomicile, vfs: Vfs) {
  return new Proxy(domicile, {
    get: (target, key) => (key === "vfs" ? vfs : Reflect.get(target, key, target)),
    has: (target, key) => key === "vfs" || key === "windows" || Reflect.has(target, key),
  });
}

/** How long the first drawing waits for a slow folder (a network share). */
const FOLDER_WAIT_MS = 150;

export const start: AppMain = (root, domicile) => {
  let folderRead: Promise<void> = Promise.resolve();
  let readFolder = (_path: string | null) => {};
  return (
  // The shell lays the window controls over the sidebar and header (`csd: true`
  // in core/data/app-modules.ts).
  mountModuleApp({
    appId: "files",
    title: "Folders",
    decorations: "host",
    // Read while the window starts, the folder is in its first drawing: asked
    // for after it, its answers would wait until that long drawing ends.
    prepare: (vfs, first) => {
      readFolder = (path) => {
        const folder = startFolder(path ?? undefined);
        if (folder.startsWith("/")) folderRead = prefetchVfsList(queryClient, withModuleVfs(domicile, vfs) as never, folder);
      };
      readFolder(first);
    },
  }, async (module) => {
    const path = await module.takeOpenFile();
    const { host: app, files, desktop, shell, instance } = module;
    let waiting = Boolean(module.given);
    let dragSeq = 0;
    void module.given?.then(() => {
      waiting = false;
    });
    const host = createStandaloneFilesHost({
      windowId: instance,
      desktop: {
        current: desktop.current,
        watch: desktop.watch,
        update: (patch) => {
          if (!desktop.update(patch)) console.warn("[piloti] settings: no dconf, nothing changed");
        },
      },
      apps: app.apps,
      files,
      shell,
      launch: (appId, payload) => app.apps.launch(appId, payload ? { payload } : undefined),
      open: (target, options) => module.request({ do: "open", path: target, ...options }),
      notify: app.notify,
      dropOut: (paths, point, appNames) =>
        module.request({ do: "drop-items", paths: [...paths], ...point, ...(appNames ? { appNames } : null) }),
      dragItems: (paths, icon, appNames, ghost) => {
        if (paths.length > 0) dragSeq += 1;
        module.request({ do: "drag-items", paths: [...paths], ...(icon ? { icon } : null), ...(appNames ? { appNames } : null), ...(ghost ? { ghost } : null), seq: dragSeq });
      },
      dragLook: (paths, look) => module.request({ do: "drag-items", paths: [...paths], ...look, lookOnly: true, seq: dragSeq }),
      dragPrepare: () => module.request({ do: "drag-prepare" }),
      // Home is where a window opens by itself. One started in advance keeps its name until it is given a folder.
      showsFolder: (folder) => {
        if (!waiting) module.nameWindow(folder.startsWith("/") && folder !== WEB_VFS_HOME ? folder : "");
      },
      watchDrag: module.onDrag,
      watchFocus: watchDocumentFocus,
    });
    const piloti = withModuleVfs(domicile, app.vfs);
    const folderThere = () => Promise.race([folderRead, new Promise<void>((resolve) => setTimeout(resolve, FOLDER_WAIT_MS))]);
    await folderThere();
    // Started in advance, on the home folder: then comes the one to open.
    const given = module.given?.then(async (next) => {
      if (next && next !== startFolder()) {
        readFolder(next);
        await folderThere();
        return next;
      }
      return null;
    });
    return () => (
      <DomicileProvider domicile={piloti as never}>
        <PilotiQueryProvider>
          <StandaloneFilesProvider host={host}>
            <GivenPath first={path} given={given} onDrawn={() => module.publish({ ready: true })}>
              {(open) => <FilesApp initialPath={open ?? undefined} windowId={instance} />}
            </GivenPath>
          </StandaloneFilesProvider>
        </PilotiQueryProvider>
      </DomicileProvider>
    );
  })(root, domicile)
  );
};
