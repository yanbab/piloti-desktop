import { describe, expect, spyOn, test } from "bun:test";
import { updateCompositorConfig, withExtensions } from "@/core/config/compositor-config";
import { HOST_NOT_FOUND, must, readHostText, warnIfFailed } from "@/core/files/host-result";
import { syncManagedGtkCssFile } from "@/core/plugins/loader";
import { createModuleEmblemStorage } from "@/platform/native/emblem-storage";

const ok = <T>(value: T) => ({ match: (on: { Ok: (v: T) => unknown }) => on.Ok(value) });
const refused = (kind: number, message = "refused") => ({
  match: (on: { Err: (e: { kind: number; message: string }) => unknown }) => on.Err({ kind, message }),
});

const USER = ".config/piloti/domicile.json";

/** A disk whose `broken` files are there but cannot be read, and that may refuse writes. */
function disk(files: Record<string, string>, { broken = [] as string[], full = false } = {}) {
  return {
    files,
    readText: async (path: string) =>
      broken.includes(path) ? refused(1) : path in files ? ok(files[path]) : refused(HOST_NOT_FOUND),
    createDir: async () => ok("created"),
    write: async (path: string, text: string) => {
      if (full) return refused(10, "disk full");
      files[path] = text;
      return ok("written");
    },
  };
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const asFiles = (d: ReturnType<typeof disk>) => d as any;

describe("host results", () => {
  test("a refusal becomes an error, a missing file null", async () => {
    const d = asFiles(disk({ a: "1" }, { broken: ["b"], full: true }));
    expect(must(d.write("a", "2"), "a")).rejects.toThrow("a: disk full");
    expect(await readHostText(d, "a")).toBe("1");
    expect(await readHostText(d, "none")).toBeNull();
    expect(readHostText(d, "b")).rejects.toThrow("refused");
  });

  test("logs a refusal as it does a throw", async () => {
    const warn = spyOn(console, "warn").mockImplementation(() => undefined);
    const d = asFiles(disk({}, { full: true }));
    expect(await warnIfFailed(d.write("a", ""), "a")).toBe(false);
    expect(await warnIfFailed(Promise.reject(new Error("gone")), "a")).toBe(false);
    expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
    expect(await warnIfFailed(asFiles(disk({})).write("a", ""), "a")).toBe(true);
  });
});

describe("compositor config", () => {
  const add = (config: string) => withExtensions(config, () => ({ web_store: ["x"] }));

  test("a change keeps the other parts, and starts from the packaged file", async () => {
    const d = disk({ "/usr/share/piloti-desktop/domicile.json": '{"input":{"keyboard":{}}}' });
    await updateCompositorConfig(asFiles(d), add);
    expect(JSON.parse(d.files[USER])).toEqual({ input: { keyboard: {} }, extensions: { web_store: ["x"] } });
  });

  test("two changes at once both land", async () => {
    const d = disk({ [USER]: "{}" });
    await Promise.all([
      updateCompositorConfig(asFiles(d), add),
      updateCompositorConfig(asFiles(d), (c) => JSON.stringify({ ...JSON.parse(c), output: 1 })),
    ]);
    expect(JSON.parse(d.files[USER])).toEqual({ extensions: { web_store: ["x"] }, output: 1 });
  });

  test("a file unreadable or not valid is left as it is", async () => {
    const unreadable = disk({ [USER]: '{"a":1}' }, { broken: [USER] });
    expect(updateCompositorConfig(asFiles(unreadable), add)).rejects.toThrow();
    const invalid = disk({ [USER]: "{ // mine" });
    await updateCompositorConfig(asFiles(invalid), add).catch(() => undefined);
    expect(unreadable.files[USER]).toBe('{"a":1}');
    expect(invalid.files[USER]).toBe("{ // mine");
  });

  test("a refused write is an error, and the next change still runs", async () => {
    await expect(updateCompositorConfig(asFiles(disk({ [USER]: "{}" }, { full: true })), add)).rejects.toThrow("disk full");
    await updateCompositorConfig(asFiles(disk({ [USER]: "{}" })), add);
  });
});

test("a gtk.css that cannot be read keeps the user's rules", async () => {
  const path = ".config/gtk-4.0/gtk.css";
  const d = disk({ [path]: "mine" }, { broken: [path] });
  await expect(syncManagedGtkCssFile(asFiles(d), ".config/gtk-4.0", [{ id: "t", css: "a{}" }])).rejects.toThrow();
  expect(d.files[path]).toBe("mine");
});

test("favorites are not written over a list that cannot be read", async () => {
  const warn = spyOn(console, "warn").mockImplementation(() => undefined);
  let readable = true;
  const written: string[] = [];
  const storage = await createModuleEmblemStorage({
    read: async () => {
      if (!readable) throw new Error("refused");
      return '["/a"]';
    },
    write: async (text) => written.push(text),
    watch: () => undefined,
  });
  readable = false;
  storage.save({ ...storage.load(), "/b": ["favorite"] }, ["/b"]);
  await new Promise((done) => setTimeout(done, 5));
  expect(written).toEqual([]);
  readable = true;
  storage.save({ ...storage.load(), "/c": ["favorite"] }, ["/c"]);
  await new Promise((done) => setTimeout(done, 5));
  expect(written).toEqual(['["/a","/c"]']);
  warn.mockRestore();
});
