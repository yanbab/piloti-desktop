/**
 * What an app remembers (`AppHost.readState`), kept in memory and written a
 * moment later. Each window of an app is a process of its own with the same
 * file: only the entries this window changed are written, over what the others
 * have left there meanwhile.
 */
export interface ModuleStateFiles {
  /** The text kept under `key`, or `null`. */
  read(key: string): Promise<string | null>;
  write(key: string, text: string): Promise<void>;
}

type Entries = Record<string, unknown>;

const isEntries = (value: unknown): value is Entries =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Each entry as text: apps change the object they were given in place. */
const snapshot = (value: unknown): Map<string, string | undefined> =>
  new Map(isEntries(value) ? Object.entries(value).map(([key, entry]) => [key, JSON.stringify(entry)]) : []);

const parse = (raw: string | null): unknown => {
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return undefined;
  }
};

const WRITE_DELAY_MS = 400;

export async function createModuleState(files: ModuleStateFiles, keys: readonly string[]) {
  const values = new Map<string, unknown>();
  /** The entries as this window last read or wrote them. */
  const known = new Map<string, Map<string, string | undefined>>();
  await Promise.all(
    keys.map(async (key) => {
      const value = parse(await files.read(key));
      if (value === undefined) return;
      values.set(key, value);
      known.set(key, snapshot(value));
    }),
  );

  const waiting = new Set<string>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running: Promise<void> | null = null;

  const write = async (key: string): Promise<void> => {
    const mine = values.get(key);
    const now = snapshot(mine);
    const before = known.get(key) ?? new Map<string, string | undefined>();
    const onDisk = isEntries(mine) ? parse(await files.read(key)) : undefined;
    let merged = mine;
    if (isEntries(mine) && isEntries(onDisk)) {
      const next: Entries = { ...onDisk };
      for (const [entry, text] of now) if (text !== before.get(entry)) next[entry] = mine[entry];
      for (const entry of before.keys()) if (!now.has(entry)) delete next[entry];
      merged = next;
    }
    await files.write(key, JSON.stringify(merged));
    known.set(key, now);
  };

  const flush = (): Promise<void> => {
    clearTimeout(timer);
    timer = undefined;
    running ??= (async () => {
      for (const key of waiting) {
        waiting.delete(key);
        await write(key).catch((error: unknown) => console.warn(`[piloti] could not save ${key}`, error));
      }
    })().finally(() => {
      running = null;
    });
    return running;
  };

  return {
    read: (key: string): unknown => values.get(key),
    write(key: string, value: unknown): void {
      values.set(key, value);
      waiting.add(key);
      timer ??= setTimeout(() => void flush(), WRITE_DELAY_MS);
    },
    /** Whether something is still to be written. */
    pending: (): boolean => waiting.size > 0 || running !== null,
    flush,
  };
}
