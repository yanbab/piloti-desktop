/**
 * What an app outside the shell may call on `piloti`, by path ("apps.launch").
 * The shell runs a call only if its path is here: the rest of its object is
 * not reachable from a module or an iframe. Arguments and results are JSON.
 */
import type { PilotiShellApi } from "@/core/ports/shell-api";

export const SHELL_CALLS = [
  "apps.list",
  "apps.launch",
  "apps.getSetting",
  "apps.setSetting",
  "windows.focus",
  "windows.close",
  "windows.minimize",
  "windows.toggleMaximize",
  "openUrl",
  "notify",
] as const;

type Async<F> = F extends (...args: infer A) => infer R ? (...args: A) => Promise<Awaited<R>> : never;

/** The contract as an app outside the shell calls it: every method answers later. */
export interface ShellCalls {
  apps: { [K in "list" | "launch" | "getSetting" | "setSetting"]: Async<PilotiShellApi["apps"][K]> };
  windows: {
    [K in "focus" | "close" | "minimize" | "toggleMaximize"]: Async<PilotiShellApi["desktop"]["windows"][K]>;
  };
  openUrl: Async<PilotiShellApi["openUrl"]>;
  notify: Async<PilotiShellApi["notify"]>;
}

export type ShellCallPath = (typeof SHELL_CALLS)[number];

const allowed: ReadonlySet<string> = new Set(SHELL_CALLS);
export const isShellCallPath = (path: unknown): path is ShellCallPath =>
  typeof path === "string" && allowed.has(path);

/** A call as sent to the shell, and its answer. */
export interface ShellCall {
  callId: string;
  path: ShellCallPath;
  args: unknown[];
}
export type ShellReply =
  | { callId: string; ok: true; value?: unknown }
  | { callId: string; ok: false; error: string };

/**
 * Runs `call` on `api` (the shell's own contract object) and says how it went.
 * A path outside `SHELL_CALLS`, or one that is not a function, is refused.
 */
export async function runShellCall(api: unknown, call: ShellCall): Promise<ShellReply> {
  const { callId, path, args } = call;
  if (!isShellCallPath(path)) return { callId, ok: false, error: `not allowed: ${String(path)}` };
  let owner: unknown = api;
  let fn: unknown = api;
  for (const part of path.split(".")) {
    owner = fn;
    fn = (owner as Record<string, unknown> | undefined)?.[part];
  }
  if (typeof fn !== "function") return { callId, ok: false, error: `not available: ${path}` };
  try {
    const value = await (fn as (...a: unknown[]) => unknown).apply(owner, args);
    return value === undefined ? { callId, ok: true } : { callId, ok: true, value };
  } catch (error) {
    return { callId, ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

/** Reads a reply back from untrusted JSON; `null` if it is not one. */
export function parseShellReply(value: unknown): ShellReply | null {
  const r = value as Partial<ShellReply> | null;
  if (!r || typeof r !== "object" || typeof r.callId !== "string") return null;
  if (r.ok === true) return "value" in r ? { callId: r.callId, ok: true, value: r.value } : { callId: r.callId, ok: true };
  if (r.ok === false) return { callId: r.callId, ok: false, error: typeof r.error === "string" ? r.error : "failed" };
  return null;
}

/** Calls waiting for their reply; each ends with one, or after `timeoutMs`. */
export function createCallClient(
  send: (call: ShellCall) => void,
  options: { timeoutMs?: number } = {},
) {
  const { timeoutMs = 15_000 } = options;
  const pending = new Map<string, { resolve(v: unknown): void; reject(e: Error): void; timer: ReturnType<typeof setTimeout> }>();
  let next = 0;
  return {
    call(path: ShellCallPath, args: unknown[]): Promise<unknown> {
      const callId = `c${++next}`;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pending.delete(callId);
          reject(new Error(`the shell did not answer ${path}`));
        }, timeoutMs);
        pending.set(callId, { resolve, reject, timer });
        send({ callId, path, args });
      });
    },
    /** Hands a reply to its call. Unknown ids (late or foreign) are ignored. */
    receive(reply: ShellReply) {
      const waiting = pending.get(reply.callId);
      if (!waiting) return;
      pending.delete(reply.callId);
      clearTimeout(waiting.timer);
      if (reply.ok) waiting.resolve(reply.value);
      else waiting.reject(new Error(reply.error));
    },
  };
}

/**
 * The calls as an object shaped like the contract (`proxy.apps.launch(…)`),
 * each returning a promise of the shell's result.
 */
export function createShellCalls(call: (path: ShellCallPath, args: unknown[]) => Promise<unknown>): ShellCalls {
  const root: Record<string, unknown> = {};
  for (const path of SHELL_CALLS) {
    const parts = path.split(".");
    let node = root;
    for (const part of parts.slice(0, -1)) node = (node[part] ??= {}) as Record<string, unknown>;
    node[parts.at(-1)!] = (...args: unknown[]) => call(path, args);
  }
  return root as unknown as ShellCalls;
}
