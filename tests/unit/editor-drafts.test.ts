import { describe, expect, spyOn, test } from "bun:test";
import { createDrafts, draftName, newUntitledKey } from "@/apps/texts/drafts";
import { createNativeVfs, type NativeVfsHost } from "@/platform/native/vfs";
import { createFakeDomicile } from "../helpers/fake-domicile";

const DIR = "/home/user/.local/state/piloti/editor";
const FILE = "/home/user/note.txt";
const setup = () => createNativeVfs(createFakeDomicile().domicile as unknown as NativeVfsHost);

describe("the Editor's unsaved text", () => {
  test("is there for the next window that opens the file", async () => {
    const vfs = setup();
    const first = createDrafts(vfs, DIR);
    first.keep({ key: FILE, text: "a", baseHash: 1 });
    first.keep({ key: FILE, text: "ab", baseHash: 1 });
    expect(first.pending()).toBe(true);
    expect(await first.flush()).toBe(true);
    expect(first.pending()).toBe(false);
    expect(await createDrafts(vfs, DIR).read(FILE)).toMatchObject({ text: "ab", baseHash: 1 });
  });

  test("two windows do not write over each other's", async () => {
    const vfs = setup();
    const [a, b] = [createDrafts(vfs, DIR), createDrafts(vfs, DIR)];
    a.keep({ key: "/home/user/a.txt", text: "from a" });
    b.keep({ key: "/home/user/b.txt", text: "from b" });
    await Promise.all([a.flush(), b.flush()]);
    const next = createDrafts(vfs, DIR);
    expect((await next.read("/home/user/a.txt"))?.text).toBe("from a");
    expect((await next.read("/home/user/b.txt"))?.text).toBe("from b");
  });

  test("goes once saved or discarded, even while it is being written", async () => {
    const vfs = setup();
    const drafts = createDrafts(vfs, DIR);
    drafts.keep({ key: FILE, text: "x" });
    drafts.drop(FILE);
    await drafts.flush();
    expect(await createDrafts(vfs, DIR).read(FILE)).toBeNull();
  });

  test("the same text is not written twice", async () => {
    const vfs = setup();
    const drafts = createDrafts(vfs, DIR);
    drafts.keep({ key: FILE, text: "x" });
    await drafts.flush();
    drafts.keep({ key: FILE, text: "x" });
    expect(drafts.pending()).toBe(false);
  });

  test("a document without a file is offered once its window is closed", async () => {
    const vfs = setup();
    const drafts = createDrafts(vfs, DIR);
    const key = newUntitledKey();
    drafts.keep({ key, text: "\n  Shopping\nmilk" });
    await drafts.flush();
    expect(await drafts.untitled()).toEqual([]);
    expect(await drafts.untitled(true)).toHaveLength(1);
    drafts.keep({ key, text: "\n  Shopping\nmilk", closed: true });
    await drafts.flush();
    const [draft] = await createDrafts(vfs, DIR).untitled();
    expect(draft?.key).toBe(key);
    expect(draftName(draft!)).toBe("Shopping");
  });

  test("says when the text could not be kept", async () => {
    const warn = spyOn(console, "warn").mockImplementation(() => {});
    const vfs = { ...setup(), write: async () => Promise.reject(new Error("disk full")) };
    const drafts = createDrafts(vfs, DIR);
    drafts.keep({ key: FILE, text: "x" });
    expect(await drafts.flush()).toBe(false);
    warn.mockRestore();
  });
});
