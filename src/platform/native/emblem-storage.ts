/**
 * Emblems on Linux live in each file's `metadata::emblems` and are read as
 * folders are listed. Only the favorites are saved besides: `gio` can't say
 * which files have one.
 */
import { memoryEmblemStorage, withFavorites, type EmblemMap, type EmblemStorage } from "@/platform/shared/emblems";
import { readVfsStateJson, subscribeVfsPath, VFS_STATE_PATHS, writeVfsStateJson } from "@/core/state/vfs-state";
import { VFS_HOME } from "@/core/state/vfs-home";
import type { Vfs } from "@/core/ports/vfs";

/** Where earlier releases saved the favorites. */
const OLD_FAVORITES = `${VFS_HOME}/.local/state/piloti/kv/piloti.web.vfs.favorites.v1`;

const isPathList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

export async function createNativeEmblemStorage(vfs: Pick<Vfs, "readText">): Promise<EmblemStorage> {
  let saved = readVfsStateJson(VFS_STATE_PATHS.favorites, isPathList);
  if (!saved) {
    try {
      const old: unknown = JSON.parse((await vfs.readText(OLD_FAVORITES).catch(() => null)) ?? "null");
      if (isPathList(old)) {
        saved = old;
        writeVfsStateJson(VFS_STATE_PATHS.favorites, old);
      }
    } catch {
      // unreadable: start without favorites
    }
  }
  const initial: EmblemMap = {};
  for (const path of saved ?? []) initial[path] = ["favorite"];
  const storage = memoryEmblemStorage(initial, (map) => {
    const favorites = Object.keys(map).filter((path) => map[path]?.includes("favorite"));
    writeVfsStateJson(VFS_STATE_PATHS.favorites, favorites.sort());
  });
  // Folders, in its own process, changes the same list.
  subscribeVfsPath(VFS_STATE_PATHS.favorites, () => {
    const { map, changed } = withFavorites(
      storage.load(),
      readVfsStateJson(VFS_STATE_PATHS.favorites, isPathList) ?? [],
    );
    if (changed.length > 0) storage.save(map, changed);
  });
  return storage;
}

/** The list of favorites as an app module reaches it. */
export interface FavoritesFile {
  read(): Promise<string | null>;
  write(text: string): Promise<unknown>;
  watch(onChange: () => void): void;
}

/**
 * The same for an app module, next to the shell: a change only adds or takes
 * off its own paths in the file, which the other may have written meanwhile.
 */
export async function createModuleEmblemStorage(file: FavoritesFile): Promise<EmblemStorage> {
  const read = async (): Promise<string[] | null> => {
    try {
      const text = await file.read();
      if (text === null) return [];
      const value: unknown = JSON.parse(text);
      return isPathList(value) ? value : null;
    } catch {
      return null; // half written, or unreadable
    }
  };
  let writes: Promise<unknown> = Promise.resolve();
  let pending = 0;
  let adopting = false;
  const storage = memoryEmblemStorage(withFavorites({}, (await read()) ?? []).map, (map, changed) => {
    if (adopting) return;
    pending += 1;
    writes = writes
      .then(async () => {
        const before = await read();
        // Never over a list that could not be read.
        if (!before) throw new Error("the list is unreadable");
        const saved = new Set(before);
        let differs = false;
        for (const path of changed) {
          const starred = map[path]?.includes("favorite") ?? false;
          if (starred === saved.has(path)) continue;
          differs = true;
          if (starred) saved.add(path);
          else saved.delete(path);
        }
        if (differs) await file.write(JSON.stringify([...saved].sort()));
      })
      .catch((error) => console.warn("[piloti] could not save the favorites", error))
      .finally(() => (pending -= 1));
  });
  file.watch(() => {
    void read().then((favorites) => {
      if (!favorites || pending > 0) return;
      const { map, changed } = withFavorites(storage.load(), favorites);
      if (changed.length === 0) return;
      adopting = true;
      storage.save(map, changed);
      adopting = false;
    });
  });
  return storage;
}
