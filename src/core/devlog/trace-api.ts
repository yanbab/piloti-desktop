import { devlog } from "@/core/devlog/devlog";

/** Calls too frequent to be worth a line unless the log is verbose. */
const QUIET = new Set(["apps.getSetting", "settings.get", "settings.schemas", "windows.workArea"]);

const describe = (args: readonly unknown[]): string =>
  args
    .filter((a) => a !== undefined && typeof a !== "function")
    .map((a) => (typeof a === "string" ? JSON.stringify(a) : (JSON.stringify(a) ?? String(a))))
    .join(", ");

/**
 * Wraps each function of `fns` so that a call is logged (category api) with its
 * arguments and how long it took; a call that fails is a warning. `prefix` is
 * the path shown ("apps"): the same line whoever calls, the shell's own UI,
 * an app module, a plugin or `window.piloti`.
 */
export function traceApi<T extends object>(prefix: string, fns: T): T {
  const out: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(fns)) {
    if (typeof value !== "function") {
      out[name] = value;
      continue;
    }
    const path = `${prefix}.${name}`;
    const level = QUIET.has(path) ? "debug" : "info";
    out[name] = (...args: unknown[]) => {
      const start = performance.now();
      const done = () => devlog("api", level, () => `${path}(${describe(args)})`, performance.now() - start);
      const failed = (error: unknown) =>
        devlog("api", "warn", () => `${path}(${describe(args)}) failed: ${error instanceof Error ? error.message : String(error)}`, performance.now() - start);
      let result: unknown;
      try {
        result = (value as (...a: unknown[]) => unknown)(...args);
      } catch (error) {
        failed(error);
        throw error;
      }
      if (result instanceof Promise) {
        result.then(done, failed);
      } else done();
      return result;
    };
  }
  return out as T;
}
