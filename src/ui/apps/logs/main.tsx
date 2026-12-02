// Domicile app module: Logs (DevTools' trace of the shell) in its own process.
// It asks the shell for the lines over the app contract (`devlog.read`).
import * as React from "react";
import { mountModuleApp } from "@/ui/apps/module-app";
import type { LogsHost } from "@/ui/apps/logs/host";
import { LogsApp } from "@/ui/apps/logs/LogsApp";

export const main = mountModuleApp(
  { appId: "logs", title: "Logs", decorations: "server" },
  async (module) => {
    const host: LogsHost = {
      read: (after, limit) => module.calls.devlog.read(after, limit),
      setVerbose: (verbose) => module.calls.devlog.setVerbose(verbose),
      openDevtools: () => void module.calls.apps.launch("console"),
    };
    return () => <LogsApp host={host} />;
  },
);
