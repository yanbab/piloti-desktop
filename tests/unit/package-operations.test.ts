import { describe, expect, it } from "bun:test";
import { createOperations, operationOn } from "@/core/packages/operations";
import type { PackageAction, PackageEntry, PackageResult, PackageRunOptions, PackageSource } from "@/core/ports/package-source";

const entry = (id: string): PackageEntry => ({ source: "test", id, name: id, installed: false, kind: "app" });
const install = (id: string): PackageAction => ({ kind: "install", entry: entry(id) });

/** A source whose runs end when told to. */
function fakeSource() {
  const runs: { action: PackageAction; options?: PackageRunOptions; end: (result: PackageResult) => void }[] = [];
  const source = {
    id: "test",
    describe: (action: PackageAction) => action.kind,
    run: (action: PackageAction, options?: PackageRunOptions) =>
      new Promise<PackageResult>((end) => {
        runs.push({ action, options, end });
        options?.signal?.addEventListener("abort", () => end({ ok: false, canceled: true }));
      }),
  } as unknown as PackageSource;
  return { source, runs };
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("operations", () => {
  it("run one at a time, in order, each package once", async () => {
    const { source, runs } = fakeSource();
    const ops = createOperations(() => undefined);
    ops.start({ source, action: install("a") });
    ops.start({ source, action: install("b") });
    ops.start({ source, action: install("a") });
    ops.start({ source, action: install("b") });
    expect(runs).toHaveLength(1);
    expect(operationOn(ops.get(), "test", "a")?.status).toBe("running");
    expect(operationOn(ops.get(), "test", "b")?.status).toBe("queued");
    runs[0]!.end({ ok: true });
    await settle();
    expect(runs).toHaveLength(2);
    expect(operationOn(ops.get(), "test", "a")).toBeUndefined();
    runs[1]!.end({ ok: true });
    await settle();
    expect(ops.get().current?.status).toBe("done");
  });

  it("a failure, even thrown, even while refreshing, does not block the next", async () => {
    const warn = console.warn;
    console.warn = () => undefined;
    const ops = createOperations(() => {
      throw new Error("the list");
    });
    const source = { id: "test", describe: () => "", run: async () => { throw new Error("boom"); } } as unknown as PackageSource;
    ops.start({ source, action: install("a") });
    ops.start({ source, action: install("b") });
    await settle();
    await settle();
    console.warn = warn;
    expect(ops.get().queue).toEqual([]);
    expect(ops.get().current).toMatchObject({ status: "error", message: "Error: boom" });
    ops.dismiss();
    expect(ops.get().current).toBeNull();
  });

  it("cancels the running one unless it is too late, and forgets one that waits", async () => {
    const { source, runs } = fakeSource();
    const ops = createOperations(() => undefined);
    ops.start({ source, action: install("a") });
    ops.start({ source, action: install("b") });
    ops.cancel(ops.get().queue[0]!.id);
    expect(ops.get().queue).toEqual([]);

    const id = ops.get().current!.id;
    runs[0]!.options!.onUpdate!({ line: "Unpacking", progress: 60, cancelable: false });
    ops.cancel(id);
    await settle();
    expect(ops.get().current?.status).toBe("running");

    runs[0]!.options!.onUpdate!({ line: "Downloading", progress: 60, cancelable: true });
    ops.cancel(id);
    await settle();
    expect(ops.get().current?.status).toBe("canceled");
  });

  it("a line the program redraws is one line of the log", () => {
    const { source, runs } = fakeSource();
    const ops = createOperations(() => undefined);
    ops.start({ source, action: install("a") });
    const { onUpdate } = runs[0]!.options!;
    onUpdate!({ line: "10%", progress: 10, row: "download" });
    onUpdate!({ line: "20%", progress: 20, row: "download" });
    expect(ops.get().current?.logs.map((l) => l.text)).toEqual(["$ install", "20%"]);
    expect(ops.get().current?.progress).toBe(20);
  });
});
