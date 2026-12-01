// Domicile app module: System in its own process. See docs/ARCHITECTURE.md.
import * as React from "react";
import { appIconThemes, createAppDescriber } from "@/core/apps/describe-apps";
import { readModuleText } from "@/platform/shared/app-module-host";
import { readSystemSample } from "@/platform/shared/system-commands";
import { mountModuleApp } from "@/ui/apps/module-app";
import { carryOverSettings, FORMER_SETTINGS, type SystemHost } from "@/ui/apps/system/host";
import { SystemApp } from "@/ui/apps/system/SystemApp";

// The shell draws this module's titlebar (`csd: false` in core/data/app-modules.ts).
export const main = mountModuleApp(
  { appId: "system", title: "System", decorations: "server" },
  async (module) => {
    carryOverSettings(await readModuleText(module.files, FORMER_SETTINGS));
    const describeApps = createAppDescriber(
      module,
      module.host.apps,
      appIconThemes(module.desktop.current()),
    );
    const host: SystemHost = {
      shell: module.shell,
      // One `sh` reads /proc, as in the shell.
      readSample: (options) =>
        readSystemSample({ vfs: module.host.vfs, processes: module.processes }, options),
      describeApps,
      simulatedProcesses: false,
    };
    return () => <SystemApp host={host} />;
  },
);
