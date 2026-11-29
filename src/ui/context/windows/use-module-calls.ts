import * as React from "react";
import { runShellCall } from "@/core/ports/shell-calls";
import { onModuleRequest, sendToModule } from "@/platform/shared/module-ipc";
import { usePiloti } from "@/platform/shared/piloti";
import { createShellContract } from "@/platform/shared/shell-contract";

/** An app module calls the app contract (`piloti.apps.list()`…): the shell runs it and answers. */
export function useModuleCalls(): void {
  const piloti = usePiloti();
  React.useEffect(
    () =>
      onModuleRequest((id, request) => {
        if (request.do !== "call") return;
        const { do: _do, ...call } = request;
        void runShellCall(createShellContract(piloti), call).then((reply) =>
          sendToModule(piloti, { to: id, type: "reply", ...reply }),
        );
      }),
    [piloti],
  );
}
