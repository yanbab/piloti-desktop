// Domicile app module: Logs (DevTools' trace of the shell) in its own process.
// It asks the shell for the lines over the app contract (`devlog.read`).
import * as React from "react";
import { mountModuleApp } from "@/apps/module-app";
import { runText } from "@/platform/shared/system-commands";
import type { LogsHost } from "@/apps/logs/host";
import { LogsApp } from "@/apps/logs/LogsApp";

export const main = mountModuleApp(
  { appId: "logs", title: "Logs", decorations: "host" },
  async (module) => {
    const host: LogsHost = {
      read: (after, limit) => module.calls.devlog.read(after, limit),
      setVerbose: (verbose) => module.calls.devlog.setVerbose(verbose),
      openDevtools: () => void module.calls.apps.launch("console"),
      run: (argv) => runText({ processes: module.processes }, argv),
      save: async (name, text) => {
        // The desktop folder's parent is the home folder.
        const home = module.host.userDir("DESKTOP").replace(/\/[^/]*$/, "");
        await module.host.vfs.write(`${home}/Downloads/${name}`, text);
      },
    };
    return () => <LogsApp host={host} />;
  },
);
