// Domicile app module: the Viewer in its own process. See docs/ARCHITECTURE.md.
import * as React from "react";
import { _ } from "@/core/util/i18n";
import { createModuleDocumentHost } from "@/platform/shared/app-module-host";
import { ImagesApp } from "@/ui/apps/images/ImagesApp";
import type { ImagesHost } from "@/ui/apps/images/host";
import { mountModuleApp } from "@/ui/apps/module-app";

// The shell draws this module's titlebar (`csd: false` in core/data/app-modules.ts).
export const main = mountModuleApp(
  { appId: "images", title: "Viewer", stateKeys: ["images-state"], decorations: "server" },
  async (module) => {
    const path = await module.takeOpenFile();
    const host: ImagesHost = {
      ...(await createModuleDocumentHost(module, module.files, () => _("Viewer"))),
      binaryFiles: true,
    };
    return () => (
      <ImagesApp host={host} initialPath={path ?? undefined} windowId={module.instance} />
    );
  },
);
