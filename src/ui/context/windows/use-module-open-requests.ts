import * as React from "react";
import { onModuleRequest } from "@/platform/shared/module-ipc";
import { useOpenPath } from "@/ui/hooks/use-open-path";

/**
 * An app module asks the shell to open a file: as the shell's
 * own Folders would, with its built-in apps and the user's default apps.
 */
export function useModuleOpenRequests(): void {
  const { openPath } = useOpenPath();
  const live = React.useRef({ openPath });
  live.current = { openPath };
  React.useEffect(
    () =>
      onModuleRequest((_id, request) => {
        if (request.do === "open") {
          void live.current.openPath(request.path, { kind: request.kind, preferApp: request.preferApp });
        }
      }),
    [],
  );
}
