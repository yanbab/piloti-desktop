import { afterEach, describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import path from "node:path";
import {
  getVfsClipboard,
  refreshVfsClipboard,
  setFileClipboardBackend,
  setVfsClipboard,
  type VfsClipboardState,
} from "@/core/files/vfs-clipboard";

const FOLDER = path.resolve(import.meta.dir, "../../rootfs/usr/share/piloti-desktop");

/** Runs Python with the script loaded as `clip`; prints JSON. */
function python(code: string): unknown {
  const load = `import importlib.util, json, sys
sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("clip", "${FOLDER}/piloti-file-clipboard.py")
clip = importlib.util.module_from_spec(spec); spec.loader.exec_module(clip)
offer = lambda formats: clip.decode(formats.__getitem__, set(formats))
`;
  return JSON.parse(execFileSync("python3", ["-c", load + code], { encoding: "utf8" }));
}

describe("the formats file managers share", () => {
  test("what is copied here reads back, cut or copied", () => {
    const paths = ["/home/u/a b é#%.txt", "/tmp/two"];
    for (const mode of ["copy", "cut"]) {
      const read = python(`print(json.dumps(offer(clip.encode("${mode}", json.loads('${JSON.stringify(paths)}')))))`);
      expect(read).toEqual({ mode, paths });
    }
  });

  test("Dolphin and PCManFM-Qt say cut beside the list", () => {
    const uris = `b"# comment\\r\\nfile:///a%20b\\r\\n"`;
    expect(python(`print(json.dumps(offer({clip.URIS: ${uris}, clip.KDE_CUT: b"1"})))`)).toEqual({ mode: "cut", paths: ["/a b"] });
    expect(python(`print(json.dumps(offer({clip.URIS: ${uris}})))`)).toEqual({ mode: "copy", paths: ["/a b"] });
  });

  test("text and web addresses are no files", () => {
    expect(python(`print(json.dumps(offer({"text/plain": b"/etc"})))`)).toBeNull();
    expect(python(`print(json.dumps(offer({clip.URIS: b"https://a.b/c"})))`)).toBeNull();
  });
});

describe("the clipboard Folders and the desktop read", () => {
  afterEach(() => {
    setFileClipboardBackend(null);
    setVfsClipboard(null);
  });

  function session(first: VfsClipboardState | null = null) {
    const state = { files: first, writes: 0, reads: 0 };
    setFileClipboardBackend({
      read: async () => (state.reads++, await Bun.sleep(2), state.files),
      write: async (next) => (state.writes++, await Bun.sleep(2), void (state.files = next)),
    });
    return state;
  }

  test("another app's copy is found, and several looks read once", async () => {
    const state = session({ mode: "cut", paths: ["/a"] });
    const [found] = await Promise.all([refreshVfsClipboard(), refreshVfsClipboard()]);
    expect(found).toEqual({ mode: "cut", paths: ["/a"] });
    expect(state.reads).toBe(1);
  });

  test("a copy here wins over a look already under way", async () => {
    const state = session({ mode: "copy", paths: ["/old"] });
    const look = refreshVfsClipboard();
    setVfsClipboard({ mode: "copy", paths: ["/new"] });
    await look;
    expect(getVfsClipboard()?.paths).toEqual(["/new"]);
    expect((await refreshVfsClipboard())?.paths).toEqual(["/new"]);
    expect(state.files?.paths).toEqual(["/new"]);
  });

  test("entries that are no file stay in the window", async () => {
    const state = session();
    setVfsClipboard({ mode: "copy", paths: ["apps://a.desktop"] });
    await refreshVfsClipboard();
    expect(state.writes).toBe(0);
    expect(getVfsClipboard()?.paths).toHaveLength(1);
  });
});
