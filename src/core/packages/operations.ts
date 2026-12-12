/**
 * What App Market is doing: one operation runs, the others wait their turn
 * (apt and flatpak lock their own databases anyway). A store, so that the
 * lists, the info pane and the footer follow it without owning it.
 */
import type {
  PackageAction,
  PackageEntry,
  PackageProgress,
  PackageResult,
  PackageSource,
} from "@/core/ports/package-source";
import { _ } from "@/core/util/i18n";

const MAX_LOG_LINES = 400;

export type OperationStatus = "queued" | "running" | "done" | "error" | "canceled";

export interface OperationLogLine {
  id: number;
  text: string;
  stream: "stdout" | "stderr" | "cmd";
  /** A line the program redraws: the next text for it replaces this one. */
  row?: string;
}

export interface OperationRequest {
  source: PackageSource;
  action: PackageAction;
  /** What it is about, for the status line and the notification. */
  title?: string;
  /** The package concerned, when there is one. */
  entry?: PackageEntry;
}

export interface Operation extends OperationRequest {
  id: number;
  status: OperationStatus;
  progress: number | null;
  message: string;
  logs: OperationLogLine[];
  cancelable: boolean;
}

export interface OperationsState {
  /** The running one, or the last that ended. */
  current: Operation | null;
  queue: readonly Operation[];
}

/** The package an action is about. */
const targetOf = ({ action, entry }: OperationRequest): string | undefined =>
  "entry" in action ? action.entry.id : "id" in action ? action.id : entry?.id;

const sameRequest = (a: OperationRequest, b: OperationRequest) =>
  a.source.id === b.source.id &&
  a.action.kind === b.action.kind &&
  targetOf(a) === targetOf(b) &&
  ("path" in a.action ? a.action.path : "") === ("path" in b.action ? b.action.path : "");

/** What is being done, or waits to be, to this package. */
export function operationOn(state: OperationsState, source: string, id: string): Operation | undefined {
  const { current, queue } = state;
  return [...(current?.status === "running" ? [current] : []), ...queue].find(
    (op) => op.source.id === source && targetOf(op) === id,
  );
}

export function createOperations(
  /** Told when one ends, before the next starts: read the lists again here. */
  onSettled: (operation: Operation, result: PackageResult) => Promise<void> | void,
) {
  let state: OperationsState = { current: null, queue: [] };
  const listeners = new Set<() => void>();
  let nextId = 1;
  let nextLog = 1;
  let running = false;
  let controller: AbortController | null = null;

  const set = (next: Partial<OperationsState>) => {
    state = { ...state, ...next };
    listeners.forEach((listener) => listener());
  };
  const patch = (change: Partial<Operation>) => {
    if (state.current) set({ current: { ...state.current, ...change } });
  };
  const line = (text: string, stream: OperationLogLine["stream"], row?: string): OperationLogLine => ({
    id: nextLog++,
    text,
    stream,
    ...(row ? { row } : {}),
  });

  const follow = (update: PackageProgress) => {
    const { current } = state;
    if (!current) return;
    const at = update.row ? current.logs.findIndex((l) => l.row === update.row) : -1;
    const logs =
      at >= 0
        ? current.logs.map((l, i) => (i === at ? { ...l, text: update.line } : l))
        : [...current.logs, line(update.line, update.stream ?? "stdout", update.row)].slice(-MAX_LOG_LINES);
    patch({
      logs,
      progress: update.progress ?? current.progress,
      message: (update.status ?? update.line) || current.message,
      cancelable: update.cancelable ?? current.cancelable,
    });
  };

  const next = async (): Promise<void> => {
    if (running) return;
    const [operation, ...queue] = state.queue;
    if (!operation) return;
    running = true;
    controller = new AbortController();
    set({
      queue,
      current: {
        ...operation,
        status: "running",
        logs: [line(`$ ${operation.source.describe(operation.action)}`, "cmd")],
      },
    });
    let result: PackageResult;
    try {
      result = await operation.source.run(operation.action, { onUpdate: follow, signal: controller.signal });
    } catch (error) {
      result = { ok: false, error: String(error) };
    }
    controller = null;
    try {
      await onSettled(state.current ?? operation, result);
    } catch (error) {
      // The work itself is done: a list that fails to load must not leave it running.
      console.warn("[piloti] App Market could not refresh its lists", error);
    }
    const message = result.ok ? _("Done") : result.canceled ? _("Operation canceled") : result.error || _("Command failed");
    patch({
      status: result.ok ? "done" : result.canceled ? "canceled" : "error",
      message,
      cancelable: false,
      ...(result.ok ? { progress: 100 } : { logs: [...(state.current?.logs ?? []), line(message, "stderr")] }),
    });
    running = false;
    void next();
  };

  return {
    get: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    start(request: OperationRequest) {
      const known = [...(running && state.current ? [state.current] : []), ...state.queue];
      if (known.some((op) => sameRequest(op, request))) return;
      const operation: Operation = {
        ...request,
        id: nextId++,
        status: "queued",
        progress: null,
        message: "",
        logs: [],
        cancelable: true,
      };
      set({ queue: [...state.queue, operation] });
      void next();
    },
    /** Stops the running one, or forgets one that waits. */
    cancel(id: number) {
      if (state.current?.id === id) {
        if (state.current.cancelable) controller?.abort();
      } else set({ queue: state.queue.filter((op) => op.id !== id) });
    },
    /** Forgets the last one that ended. */
    dismiss() {
      if (!running) set({ current: null });
    },
  };
}

export type Operations = ReturnType<typeof createOperations>;
