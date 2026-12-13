import { describe, expect, test } from "bun:test";
import { createModuleState } from "@/core/apps/module-state";

type Views = Record<string, { zoom: number }>;

function disk(seed?: unknown) {
  const texts = new Map<string, string>(seed === undefined ? [] : [["views", JSON.stringify(seed)]]);
  const files = {
    read: async (key: string) => texts.get(key) ?? null,
    write: async (key: string, text: string) => void texts.set(key, text),
  };
  return { files, views: () => JSON.parse(texts.get("views") ?? "null") as unknown };
}

describe("what the windows of an app remember", () => {
  test("a window keeps what another one wrote", async () => {
    const { files, views } = disk({ a: { zoom: 1 }, b: { zoom: 1 } });
    const [first, second] = [await createModuleState(files, ["views"]), await createModuleState(files, ["views"])];
    // As the apps do: the object they read is changed in place.
    const mine = first.read("views") as Views;
    mine.a = { zoom: 2 };
    first.write("views", mine);
    await first.flush();
    second.write("views", { ...(second.read("views") as Views), b: { zoom: 3 } });
    await second.flush();
    expect(views()).toEqual({ a: { zoom: 2 }, b: { zoom: 3 } });
  });

  test("a removed entry goes, and stays gone", async () => {
    const { files, views } = disk({ a: { zoom: 1 }, b: { zoom: 1 } });
    const [first, second] = [await createModuleState(files, ["views"]), await createModuleState(files, ["views"])];
    const mine = first.read("views") as Views;
    delete mine.a;
    first.write("views", mine);
    await first.flush();
    second.write("views", { ...(second.read("views") as Views), c: { zoom: 1 } });
    await second.flush();
    expect(views()).toEqual({ b: { zoom: 1 }, c: { zoom: 1 } });
  });

  test("starts without a file, and a list is written whole", async () => {
    const { files, views } = disk();
    const state = await createModuleState(files, ["views"]);
    expect(state.read("views")).toBeUndefined();
    state.write("views", [1, 2]);
    expect(state.pending()).toBe(true);
    await state.flush();
    expect(state.pending()).toBe(false);
    state.write("views", [3]);
    await state.flush();
    expect(views()).toEqual([3]);
  });

  test("a value written during a write is not lost", async () => {
    const { files, views } = disk();
    const state = await createModuleState(files, ["views"]);
    state.write("views", { a: 1 });
    const done = state.flush();
    await Promise.resolve();
    state.write("views", { a: 2 });
    await done;
    await state.flush();
    expect(views()).toEqual({ a: 2 });
  });
});
