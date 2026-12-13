/** Keeps a Folders window ready in advance (`platform/shared/spare-module.ts`). */
import * as React from "react";
import { hostFiles } from "@/core/files/host-files";
import { getRunIn } from "@/core/windows/run-mode";
import { startSpareModule } from "@/platform/shared/desktop-integration";
import type { Piloti } from "@/platform/shared/piloti";
import { leftSpares, onSpareChange, SPARE_APP, spareVersion, withoutSpare } from "@/platform/shared/spare-module";

/** After the session's own start. */
const FIRST_MS = 15_000;
/** After one is taken: its window draws first. */
const NEXT_MS = 4000;
/** One that closed on its own, or could not start, is not tried again at once. */
const RETRY_MS = 60_000;
/** It holds about 60 MB: none is kept on a computer short of memory. */
const MIN_AVAILABLE_KB = 600 * 1024;

async function roomForSpare(piloti: Piloti): Promise<boolean> {
  const text = await hostFiles(piloti).readText("/proc/meminfo").then(
    (res) => res.match({ Ok: (t) => t, Err: () => "" }),
    () => "",
  );
  return Number(/^MemAvailable:\s*(\d+)/m.exec(text)?.[1] ?? 0) >= MIN_AVAILABLE_KB;
}

type BrowserWindows = NonNullable<Piloti["browser"]["windows"]>;

/** The browser windows the user has: all but the one that waits. */
export function useSpareModule(piloti: Piloti, all: BrowserWindows, enabled: boolean): BrowserWindows {
  const version = React.useSyncExternalStore(onSpareChange, spareVersion);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `version`: a claimed window shows without a change of the list
  const visible = React.useMemo(() => withoutSpare(all), [all, version]);

  const leftKey = leftSpares(all).join(" ");
  React.useEffect(() => {
    for (const id of leftKey ? leftKey.split(" ") : []) piloti.browser.close(id);
  }, [leftKey, piloti]);

  React.useEffect(() => {
    if (!enabled) return;
    const start = async () => {
      if (getRunIn(SPARE_APP) === "isolated" && (await roomForSpare(piloti))) await startSpareModule(piloti);
    };
    const tryStart = () => void start().catch((error) => console.warn("[Piloti] no window in advance", error));
    const timer = setTimeout(tryStart, version === 0 ? FIRST_MS : NEXT_MS);
    const retry = setInterval(tryStart, RETRY_MS);
    return () => {
      clearTimeout(timer);
      clearInterval(retry);
    };
  }, [enabled, piloti, version]);

  return visible;
}
