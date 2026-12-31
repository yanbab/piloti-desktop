import { loadAppCatalog } from "./platform/shared/app-catalog";
import { hostFiles } from "@/core/files/host-files";
import { attachConsoleDiskSink, installConsoleCapture } from "./core/util/console-store";
import { createShellLogWriter } from "./platform/shared/shell-log";
import { profileStartup } from "./core/util/startup-profile";
import { startStallMonitor } from "./core/util/stall-monitor";
import { loadSystemLanguage } from "./core/util/system-language";
import { startBootPhase } from "./core/util/perf-log";
import type { Shell as ShellModule } from "@domicile-desktop/sdk/shell";
import "./ui/styles/globals.css";
import { ensureBlackBackdrop, hideForBoot, revealAfterFirstFrame } from "./ui/fx/boot-fade";
import { showBootLogo } from "./ui/fx/boot-logo";
import { setKeyTyper } from "./ui/edit/edit-commands";
import { typeKeyChord } from "./platform/shared/system-commands";
import { nativeEngine, setEngine } from "./core/ports/engine";
import type { Vfs } from "./core/ports/vfs";

setEngine(nativeEngine);
// Black as soon as the styles are in: they paint the window grey otherwise.
ensureBlackBackdrop();

/**
 * Entry of the native shell. The VFS root must be the real `$HOME`, and VFS
 * modules read it when they load, so ask the compositor for it first and only
 * then load the desktop (see `src/platform/shared/vfs-home.ts`).
 *
 * Files are the disk's: no browser storage, no demo tree. Piloti's own state files are read back from `$HOME` before the desktop
 * starts.
 */
async function boot(root: HTMLElement, piloti: Parameters<ShellModule>[1]) {
  const finishState = startBootPhase("home + saved state");
  let nativeVfs: Vfs | undefined;
  let apps: Promise<void> | undefined;
  const loadApps = () =>
    (apps ??= (async () => {
      const finishApps = startBootPhase("app descriptions");
      await loadAppCatalog(piloti);
      finishApps();
    })());
  try {
    const finishHome = startBootPhase("stat $HOME");
    // The language with it: modules translate from the moment they load.
    const [stat] = await Promise.all([
      hostFiles(piloti).stat("."),
      loadSystemLanguage(hostFiles(piloti)),
    ]);
    finishHome();
    const home = stat.unwrapOr(undefined as never)?.realPath;
    if (home && home.startsWith("/")) {
      (globalThis as { __PILOTI_VFS_HOME__?: string }).__PILOTI_VFS_HOME__ = home;
      const [
        { createNativeVfs },
        { setEmblems },
        { createNativeEmblemStorage },
        { createNativeStateStore },
        { setStateSource },
        { reportFsError },
        emblems,
      ] = await Promise.all([
        import("@/platform/native/vfs"),
        import("@/platform/native/gio"),
        import("@/platform/native/emblem-storage"),
        import("@/platform/native/state-store"),
        import("@/core/state/vfs-state"),
        import("@/platform/shared/fs-bridge"),
        import("@/platform/shared/emblems"),
      ]);
      nativeVfs = createNativeVfs(piloti);
      // Emblems (favorites included) live in the file's gio `metadata::emblems`, like other file managers.
      emblems.setEmblemPersist((path, names) =>
        setEmblems(piloti.processes, path, names, emblems.MANAGED_GNOME_EMBLEMS).catch((error: unknown) => void reportFsError("set emblems of", path, error)),
      );
      const statVfs = nativeVfs;
      const loadState = async () => {
        const finishPreload = startBootPhase("saved state files");
        setStateSource(
          await createNativeStateStore(statVfs, home, {
            onWriteError: (path, error) => reportFsError("save", path, error),
          }),
        );
        // After the state store: the favorites are one of its files.
        emblems.setEmblemStorage(await createNativeEmblemStorage(statVfs));
        finishPreload();
      };
      // Desktop settings in dconf when Piloti's schemas are installed.
      const loadSettings = async () => {
        const finishSettings = startBootPhase("settings backend");
        const { selectNativeSettingsBackend } = await import("@/platform/native/settings-backend");
        const backend = await selectNativeSettingsBackend(piloti, {
          home,
          exists: async (path) => (await statVfs.stat(path).catch(() => null)) !== null,
          readText: (path) => statVfs.readText(path),
        }).catch(() => "keyfile");
        finishSettings(backend);
      };
      await Promise.all([loadState(), loadSettings(), loadApps()]);
    }
  } catch (error) {
    console.error("Could not resolve $HOME; using the virtual /home/user", error);
  }
  finishState();
  await loadApps();
  const finishImport = startBootPhase("desktop module");
  // Imported late, like the desktop: no module may be loaded before `$HOME` is known.
  const [app, { createNativeVfs }, { withVfs }, { ensureLocale }] = await Promise.all([
    import("./piloti-desktop-app"),
    import("@/platform/native/vfs"),
    import("@/platform/shared/with-vfs"),
    import("@/core/util/i18n"),
  ]);
  // The language's strings before the first drawing.
  await ensureLocale();
  finishImport();
  const finishRender = startBootPhase("first render");
  app.Shell(root, withVfs(piloti, nativeVfs ?? createNativeVfs(piloti)));
  revealAfterFirstFrame(root);
  finishRender();
}

export const Shell: ShellModule = (root, piloti) => {
  // Black until the wallpaper: `globals.css` paints the window colour behind
  // every page, and `hideForBoot` below puts black over it.
  root.style.backgroundColor = "transparent";
  // Log from the first line, so a start that hangs still leaves its trace.
  installConsoleCapture();
  attachConsoleDiskSink(createShellLogWriter(piloti));
  startStallMonitor();
  hideForBoot(root);
  showBootLogo();
  // Cut, copy and paste from menus are typed: the page may not read the clipboard.
  setKeyTyper((chord) => typeKeyChord(piloti, chord));
  void boot(root, profileStartup(piloti));
};
