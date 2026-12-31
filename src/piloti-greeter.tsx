/// <reference types="@domicile-desktop/react/elements" />
import { loadAppCatalog } from "./platform/shared/app-catalog";
import { hostFiles } from "./core/files/host-files";
import { loadSystemLanguage } from "./core/util/system-language";
import "./ui/styles/globals.css";
import { ensureBlackBackdrop } from "./ui/fx/boot-fade";
import { showBootLogo } from "./ui/fx/boot-logo";
import type { Shell as ShellModule } from "@domicile-desktop/sdk/shell";

/**
 * Standalone Domicile Wayland Display Manager Greeter shell (`dist/greeter.js`).
 * Intended to be launched by `greetd` via `/usr/bin/piloti-greeter`.
 *
 * Like the shell (`piloti-desktop.tsx`), it asks for `$HOME` before loading
 * anything that reads it, then loads its saved state.
 */
async function boot(root: HTMLElement, domicile: Parameters<ShellModule>[1]) {
  let home: string | undefined;
  try {
    const [stat] = await Promise.all([
      hostFiles(domicile).stat("."),
      loadSystemLanguage(hostFiles(domicile)),
    ]);
    home = stat.unwrapOr(undefined as never)?.realPath;
    if (home) (globalThis as { __PILOTI_VFS_HOME__?: string }).__PILOTI_VFS_HOME__ = home;
  } catch (error) {
    console.error("Could not resolve $HOME", error);
  }
  // Only now: these read `$HOME` when they load.
  const [{ createNativeVfs }, { withVfs }, { createNativeStateStore }, { setStateSource }] =
    await Promise.all([
      import("./platform/native/vfs"),
      import("./platform/shared/with-vfs"),
      import("./platform/native/state-store"),
      import("./core/state/vfs-state"),
    ]);
  const vfs = createNativeVfs(domicile);
  const piloti = withVfs(domicile, vfs);
  const loadState = async () => {
    if (home) setStateSource(await createNativeStateStore(vfs, home));
  };
  await Promise.all([
    loadState().catch((error) => console.error("Could not load the greeter's saved state", error)),
    loadAppCatalog(piloti).catch((error) => console.error("No app descriptions", error)),
  ]);
  const [{ mountGreeter }, { ensureLocale }] = await Promise.all([
    import("./piloti-greeter-app"),
    import("./core/util/i18n"),
  ]);
  await ensureLocale();
  mountGreeter(root, piloti);
}

// The greeter is a shell (never an app module): its host has all file calls.
export const Shell: ShellModule = (root, domicile) => {
  // Black from the first frame: the styles paint the window grey otherwise.
  root.style.backgroundColor = "transparent";
  ensureBlackBackdrop();
  // Plymouth's logo stays, through the login and until the session starts.
  showBootLogo();
  void boot(root, domicile);
};
