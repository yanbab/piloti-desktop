/** The Images in a shell window, or its demo iframe. */
import * as React from "react";
import { getEngine } from "@/core/ports/engine";
import { createShellDocumentHost } from "@/platform/shared/app-shell-host";
import { usePiloti } from "@/platform/shared/piloti";
import { ImagesApp } from "@/ui/apps/images/ImagesApp";
import type { ImagesHost } from "@/ui/apps/images/host";

export const ShellImagesApp = (props: { initialPath?: string; windowId?: string }) => {
  const piloti = usePiloti();
  const host = React.useMemo<ImagesHost>(
    () => ({
      ...createShellDocumentHost(piloti),
      binaryFiles: getEngine().capabilities.realFilesystem,
    }),
    [piloti],
  );
  return <ImagesApp {...props} host={host} />;
};
