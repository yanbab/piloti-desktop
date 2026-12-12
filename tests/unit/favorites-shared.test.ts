import { describe, expect, test } from "bun:test";
import { createModuleEmblemStorage } from "@/platform/native/emblem-storage";
import { withFavorites } from "@/platform/shared/emblems";

const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

describe("favorites shared by the shell and Folders", () => {
  test("withFavorites keeps the other emblems", () => {
    const { map, changed } = withFavorites({ "/a": ["favorite", "work"], "/b": ["work"] }, ["/b"]);
    expect(map).toEqual({ "/a": ["work"], "/b": ["favorite", "work"] });
    expect(changed.sort()).toEqual(["/a", "/b"]);
  });

  test("a change leaves what the other process wrote", async () => {
    let text: string | null = '["/a"]';
    let changed = () => {};
    const storage = await createModuleEmblemStorage({
      read: async () => text,
      write: async (next) => void (text = next),
      watch: (onChange) => void (changed = onChange),
    });
    expect(storage.load()).toEqual({ "/a": ["favorite"] });
    text = '["/a","/shell"]';
    storage.save({ "/a": ["favorite"], "/mine": ["favorite"] }, ["/mine"]);
    await settle();
    expect(JSON.parse(text!)).toEqual(["/a", "/mine", "/shell"]);
    changed();
    await settle();
    expect(Object.keys(storage.load()).sort()).toEqual(["/a", "/mine", "/shell"]);
  });
});
