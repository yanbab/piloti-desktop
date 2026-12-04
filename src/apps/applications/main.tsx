// Domicile app module: Applications in its own process. See docs/ARCHITECTURE.md.
//
// Learns `$HOME` before importing `module.tsx` (`homeNotReadEarly` checks the build).
import type { AppMain } from "@domicile-desktop/sdk/app";
import { hostFiles } from "@/core/files/host-files";

export const main: AppMain = async (root, domicile) => {
  const stat = await hostFiles(domicile).stat(".");
  const home = stat.unwrapOr(undefined as never)?.realPath;
  if (home?.startsWith("/")) {
    (globalThis as { __PILOTI_VFS_HOME__?: string }).__PILOTI_VFS_HOME__ = home;
  }
  const { start } = await import("@/apps/applications/module");
  return start(root, domicile);
};

