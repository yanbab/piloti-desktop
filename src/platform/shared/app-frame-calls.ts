/** The app contract's calls for an app in the demo's iframe: the page around it runs them. */
import { createCallClient, createShellCalls, parseShellReply, type ShellCalls } from "@/core/ports/shell-calls";
import { postToShell, type ShellToAppMessage } from "@/platform/shared/app-bridge";

const byWindow = new Map<string, ShellCalls>();

/** The frame's calls; one set per window, so one listener for the replies. */
export function createFrameShellCalls(windowId: string): ShellCalls {
  const known = byWindow.get(windowId);
  if (known) return known;
  const calls = makeFrameShellCalls(windowId);
  byWindow.set(windowId, calls);
  return calls;
}

function makeFrameShellCalls(windowId: string): ShellCalls {
  const client = createCallClient((call) =>
    postToShell({ type: "piloti:shell-request", windowId, request: { do: "call", ...call } }),
  );
  window.addEventListener("message", (e: MessageEvent) => {
    const data = e.data as ShellToAppMessage | undefined;
    if (data?.type !== "piloti:shell-reply") return;
    const reply = parseShellReply(data.reply);
    if (reply) client.receive(reply);
  });
  return createShellCalls(client.call);
}
