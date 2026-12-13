import type { Vfs } from "@/core/ports/vfs";

/**
 * Unsaved text, kept until it is saved or discarded: one file per document, so
 * two windows never write over each other's. A document without a file yet has
 * a name of its own (`newUntitledKey`) instead of a path.
 */
export interface Draft {
  /** The file's path, or the name of a document that has none. */
  key: string;
  text: string;
  /** Hash of the file text the edits started from. */
  baseHash?: number;
  /** A document without a file, whose window is closed: another may take it. */
  closed?: boolean;
  updatedAt: number;
}

const UNTITLED = "untitled:";

export const newUntitledKey = (): string => `${UNTITLED}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/** FNV-1a: tells whether a file is still the one that was edited. */
export function textHash(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return hash >>> 0;
}

const draftFileName = (key: string) =>
  key.startsWith(UNTITLED)
    ? `untitled-${key.slice(UNTITLED.length)}.json`
    : `${textHash(key).toString(16).padStart(8, "0")}-${key.length}.json`;

function parseDraft(raw: string | null): Draft | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<Draft> | null;
    return value && typeof value.key === "string" && typeof value.text === "string"
      ? { ...value, key: value.key, text: value.text, updatedAt: Number(value.updatedAt) || 0 }
      : null;
  } catch {
    return null;
  }
}

/** What names a draft without a file: its first words. */
export const draftName = (draft: Draft): string =>
  (draft.text.split("\n").find((line) => line.trim()) ?? "").trim().slice(0, 60);

const sameDraft = (a: Draft, b: Omit<Draft, "updatedAt">) =>
  a.text === b.text && a.baseHash === b.baseHash && Boolean(a.closed) === Boolean(b.closed);

export function createDrafts(vfs: Pick<Vfs, "readText" | "write" | "list" | "createDir" | "remove">, dir: string) {
  /** What the disk holds, as far as this window knows. */
  const stored = new Map<string, Draft>();
  /** What it should hold, not written yet (`null`: nothing). */
  const wanted = new Map<string, Draft | null>();
  const file = (key: string) => `${dir}/${draftFileName(key)}`;
  let running: Promise<boolean> | null = null;

  const write = async (): Promise<boolean> => {
    let ok = true;
    for (;;) {
      const next = wanted.entries().next().value;
      if (!next) return ok;
      const [key, draft] = next;
      wanted.delete(key);
      try {
        if (draft) {
          await vfs.createDir(dir);
          await vfs.write(file(key), JSON.stringify(draft));
          stored.set(key, draft);
        } else {
          await vfs.remove(file(key));
          stored.delete(key);
        }
      } catch (error) {
        console.warn("Could not keep the unsaved text of", key, error);
        ok = false;
      }
    }
  };
  const start = () => {
    running ??= write().finally(() => {
      running = null;
    });
    return running;
  };

  return {
    async read(key: string): Promise<Draft | null> {
      const draft = parseDraft(await vfs.readText(file(key)).catch(() => null));
      // Another file may have the same hash.
      if (draft?.key !== key) return null;
      stored.set(key, draft);
      return draft;
    },
    /** Keeps `draft`, unless it is the one already kept. */
    keep(draft: Omit<Draft, "updatedAt">): void {
      const last = wanted.has(draft.key) ? wanted.get(draft.key) : stored.get(draft.key);
      if (last && sameDraft(last, draft)) return;
      wanted.set(draft.key, { ...draft, updatedAt: Date.now() });
      void start();
    },
    /** Saved or discarded: nothing to keep any more. */
    drop(key: string): void {
      if (!wanted.has(key) && !stored.has(key) && !running) return;
      wanted.set(key, null);
      void start();
    },
    /** Whether something is still to be written. */
    pending: (): boolean => running !== null,
    /** Resolves once all is written: `false` if some of it could not be. */
    flush: async (): Promise<boolean> => (running ? running : true),
    /** The documents without a file, latest first; only those no window holds unless `all`. */
    async untitled(all = false): Promise<Draft[]> {
      const entries = (await vfs.list(dir).catch(() => null)) ?? [];
      const drafts = await Promise.all(
        entries
          .filter((e) => e.name.startsWith("untitled-"))
          .map(async (e) => parseDraft(await vfs.readText(`${dir}/${e.name}`).catch(() => null))),
      );
      return drafts
        .filter((d): d is Draft => d !== null && (all || d.closed === true))
        .sort((a, b) => b.updatedAt - a.updatedAt);
    },
  };
}

export type Drafts = ReturnType<typeof createDrafts>;
