/** What each source has: whether it is there, what is installed, what can be updated. */
import * as React from "react";
import type {
  PackageAvailability,
  PackageEntry,
  PackageSource,
  PackageUpdate,
} from "@/core/ports/package-source";

export interface SourceState {
  source: PackageSource;
  /** `null` until it is known. */
  availability: PackageAvailability | null;
  installed: PackageEntry[];
  updates: PackageUpdate[];
  /** Why the updates could not be read. */
  updatesError: string | null;
  /** When the updates were last read (ms). */
  checkedAt?: number;
}

const EMPTY: Omit<SourceState, "source"> = {
  availability: null,
  installed: [],
  updates: [],
  updatesError: null,
};

export function useSources(sources: readonly PackageSource[]) {
  const [states, setStates] = React.useState<SourceState[]>(() =>
    sources.map((source) => ({ source, ...EMPTY })),
  );
  const alive = React.useRef(true);
  React.useEffect(() => {
    alive.current = true;
    return () => void (alive.current = false);
  }, []);

  /** Reads one again; what is installed is returned as soon as it is known. */
  const refresh = React.useCallback(async (source: PackageSource): Promise<PackageEntry[]> => {
    const patch = (change: Partial<SourceState>) => {
      if (!alive.current) return;
      setStates((prev) => prev.map((s) => (s.source === source ? { ...s, ...change } : s)));
    };
    const availability = await source.probe().catch(() => ({ available: false }));
    patch({ availability });
    if (!availability.available) return [];
    // The network may be slow or away: the installed list does not wait for it.
    void source.listUpdates().then(
      (updates) => patch({ updates, updatesError: null, checkedAt: Date.now() }),
      (error: unknown) =>
        patch({ updatesError: error instanceof Error ? error.message : String(error), checkedAt: Date.now() }),
    );
    const installed = await source.listInstalled();
    patch({ installed });
    return installed;
  }, []);

  React.useEffect(() => {
    for (const source of sources) void refresh(source).catch(() => undefined);
  }, [refresh, sources]);

  return { states, refresh };
}
