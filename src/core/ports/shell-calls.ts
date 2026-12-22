/**
 * What an app outside the shell may call on `piloti`, by path ("apps.launch").
 * The shell runs a call only if its path is here: the rest of its object is
 * not reachable from a module or an iframe. Arguments and results are JSON.
 */
import { MAX_LIVE_ICON_BYTES } from "@/core/apps/dock-live-icon";
import type { DevlogRead } from "@/core/devlog/devlog";
import type { PilotiShellApi } from "@/core/ports/shell-api";

/**
 * The version of this contract. A path or argument change that old apps
 * cannot follow raises it; an app built for another one says so
 * (`calls.apiVersion()`), and the shell answers only what it still knows.
 */
export const SHELL_API_VERSION = 1;

export const SHELL_CALLS = [
  "apiVersion",
  "apps.list",
  "apps.launch",
  "apps.getSetting",
  "apps.setSetting",
  "apps.setBadgeCount",
  "apps.setProgress",
  "apps.setIcon",
  "windows.focus",
  "windows.close",
  "windows.minimize",
  "windows.toggleMaximize",
  "openUrl",
  "notify",
  "devlog.read",
  "devlog.setVerbose",
] as const;

type Async<F> = F extends (...args: infer A) => infer R ? (...args: A) => Promise<Awaited<R>> : never;

/** The contract as an app outside the shell calls it: every method answers later. */
export interface ShellCalls {
  apiVersion(): Promise<number>;
  apps: {
    [K in "list" | "launch" | "getSetting" | "setSetting"]: Async<PilotiShellApi["apps"][K]>;
  } & {
    setBadgeCount(appId: string, count: number): Promise<void>;
    setProgress(appId: string, progress: number | null): Promise<void>;
    /** Replaces the Dock icon with an SVG document; `null` gives the app's own back. */
    setIcon(appId: string, svg: string | null): Promise<void>;
  };
  windows: {
    [K in "focus" | "close" | "minimize" | "toggleMaximize"]: Async<PilotiShellApi["desktop"]["windows"][K]>;
  };
  openUrl: Async<PilotiShellApi["openUrl"]>;
  notify: Async<PilotiShellApi["notify"]>;
  /** The shell's trace, for DevTools (`core/devlog/devlog.ts`). */
  devlog: {
    /** The lines newer than `after`, oldest first. */
    read(after?: number, limit?: number): Promise<DevlogRead>;
    /** Also record the chatty lines (VFS reads, focus, IPC). */
    setVerbose(verbose: boolean): Promise<void>;
  };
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

const isString = (v: unknown): v is string => typeof v === "string";
const optional = <T>(v: unknown, ok: (v: unknown) => v is T): v is T | undefined => v == null || ok(v);
const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** Keeps only the named keys of `v`, each of the right type; `null` if one is wrong. */
function pick(v: unknown, keys: Record<string, (x: unknown) => boolean>): Record<string, unknown> | undefined | null {
  if (v == null) return undefined;
  if (!isObject(v)) return null;
  const out: Record<string, unknown> = {};
  for (const [key, ok] of Object.entries(keys)) {
    if (v[key] === undefined) continue;
    if (!ok(v[key])) return null;
    out[key] = v[key];
  }
  return out;
}
const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isBool = (v: unknown): v is boolean => typeof v === "boolean";
const isUrgency = (v: unknown): v is "low" | "normal" | "critical" =>
  v === "low" || v === "normal" || v === "critical";

/**
 * The arguments of a call, cleaned: only what the contract names, each of its
 * type. `null` if they are not those of the call, which then does not run.
 */
export function checkArgs(path: ShellCallPath, args: readonly unknown[]): unknown[] | null {
  const [a, b, c] = args;
  switch (path) {
    case "apiVersion":
      return [];
    case "apps.list": {
      const options = pick(a, { deferIconDataLoad: isBool, locale: isString, iconSize: isNumber, iconScale: isNumber });
      return options === null ? null : [options];
    }
    case "apps.launch": {
      const options = pick(b, { payload: isString, forceNew: isBool });
      return isString(a) && a && options !== null ? [a, options] : null;
    }
    case "apps.getSetting":
      return isString(a) && isString(b) ? [a, b] : null;
    case "apps.setSetting":
      return isString(a) && isString(b) && (c === null || isString(c)) ? [a, b, c] : null;
    case "apps.setBadgeCount":
      return isString(a) && isNumber(b) ? [a, b] : null;
    case "apps.setProgress":
      return isString(a) && (b === null || isNumber(b)) ? [a, b] : null;
    case "apps.setIcon":
      return isString(a) && (b === null || (isString(b) && b.length <= MAX_LIVE_ICON_BYTES)) ? [a, b] : null;
    case "windows.focus":
    case "windows.close":
    case "windows.minimize":
    case "windows.toggleMaximize":
      return isString(a) && a ? [a] : null;
    case "openUrl": {
      const options = pick(b, { title: isString, asApp: isBool });
      return isString(a) && /^[a-z][a-z0-9+.-]*:/i.test(a) && options !== null ? [a, options] : null;
    }
    case "devlog.read":
      return optional(a, isNumber) && optional(b, isNumber) ? [a, b] : null;
    case "devlog.setVerbose":
      return isBool(a) ? [a] : null;
    case "notify": {
      const note = pick(a, { summary: isString, body: isString, urgency: isUrgency, appName: isString, launch: isString });
      return note && isString(note.summary) ? [note] : null;
    }
  }
}

/**
 * Runs `call` on `api` (the shell's own contract object) and says how it went.
 * A path outside `SHELL_CALLS`, or one that is not a function, is refused.
 */
export async function runShellCall(api: unknown, call: ShellCall): Promise<ShellReply> {
  const { callId, path } = call;
  if (!isShellCallPath(path)) return { callId, ok: false, error: `not allowed: ${String(path)}` };
  const args = checkArgs(path, Array.isArray(call.args) ? call.args : []);
  if (!args) return { callId, ok: false, error: `bad arguments: ${path}` };
  let owner: unknown = api;
  let fn: unknown = api;
  for (const part of path.split(".")) {
    owner = fn;
    fn = (owner as Record<string, unknown> | undefined)?.[part];
  }
  if (typeof fn !== "function") return { callId, ok: false, error: `not available: ${path}` };
  // The shell's API traces each call it runs (`traceApi`); DevTools' own reads stay out of it.
  try {
    const value = await (fn as (...a: unknown[]) => unknown).apply(owner, args);
    return value === undefined ? { callId, ok: true } : { callId, ok: true, value };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { callId, ok: false, error: message };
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
