import { parsePolkitEvent } from "@/core/polkit/agent-events";
import { polkitPrompts } from "@/core/polkit/prompt-store";
import type { Piloti } from "@/platform/shared/piloti";
import { stopForeignPolkitAgent } from "@/platform/shared/system-commands";
import { runText } from "./exec";

export const POLKIT_AGENT_PATH = "/usr/libexec/piloti-desktop/piloti-polkit-agent";

/**
 * Starts Piloti's own polkit agent (a separate process, see its header) and
 * feeds its requests to the admin-password dialog. Resolves `true` when it
 * registered with polkitd; `false` (not installed, python3-gi missing, another
 * agent already serves the session) lets the caller fall back to a GTK agent.
 */
export async function startPilotiPolkitAgent(piloti: Piloti): Promise<boolean> {
  const present = await runText(piloti, ["sh", "-c", `[ -x ${POLKIT_AGENT_PATH} ] && echo yes`]);
  if (present?.trim() !== "yes") return false;
  await stopForeignPolkitAgent(piloti);
  const spawned = await piloti.processes.spawn([POLKIT_AGENT_PATH], { stdin: true }).catch(() => null);
  const proc = spawned?.match({ Ok: (p) => p, Err: () => null }) ?? null;
  if (!proc) return false;

  const encoder = new TextEncoder();
  const send = (event: object) => void proc.write(encoder.encode(`${JSON.stringify(event)}\n`));
  let ready: (ok: boolean) => void = () => {};
  const registered = new Promise<boolean>((resolve) => (ready = resolve));

  void (async () => {
    const reader = proc.stdout.getReader();
    const decoder = new TextDecoder();
    let pending = "";
    for (;;) {
      const next = await reader.read().catch(() => ({ done: true as const, value: undefined }));
      if (next.done) break;
      pending += decoder.decode(next.value, { stream: true });
      let nl: number;
      while ((nl = pending.indexOf("\n")) >= 0) {
        const event = parsePolkitEvent(pending.slice(0, nl));
        pending = pending.slice(nl + 1);
        if (!event) continue;
        if (event.type === "ready") ready(true);
        else polkitPrompts.push(event);
      }
    }
  })();
  void proc.exited.then(() => {
    ready(false);
    polkitPrompts.connect(null);
  });

  polkitPrompts.connect({
    answer: (id, text) => send({ type: "answer", id, text }),
    identity: (id, name) => send({ type: "identity", id, name }),
    cancel: (id) => send({ type: "cancel", id }),
  });
  // Registering takes a moment; an agent that is going to fail exits first.
  const ok = await Promise.race([registered, new Promise<boolean>((r) => setTimeout(() => r(false), 5000))]);
  if (!ok) proc.kill();
  return ok;
}
