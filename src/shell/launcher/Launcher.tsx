/** The Launcher (Super): a search field over apps, windows, files and actions. */
import * as React from "react";
import type { LauncherItem, LauncherWindow } from "@/core/launcher/items";
import { completionFor, firstResults, followSelection, launcherKey } from "@/core/launcher/selection";
import { _ } from "@/core/util/i18n";
import { countRender } from "@/core/util/render-stats";
import { Command, CommandInput, CommandList } from "@/ui/components/ui/command";
import { type DesktopWindowInstance, useWindowActions, useWindowManagerSelector } from "@/ui/context/DesktopStateContext";
import { takeLauncherTypeahead } from "@/ui/context/windows/launcher-typeahead";
import { LauncherGrips } from "./LauncherGrips";
import { LauncherResults } from "./LauncherResults";
import { loadQueryHistory, loadRecentLaunches, saveQueryHistory, saveRecentLaunch } from "./launcher-state";
import { useLauncherFrame } from "./use-launcher-frame";
import { useLauncherSections } from "./use-launcher-sections";

/** More rows than the tallest launcher shows. */
const FIRST_DRAWN_ITEMS = 40;

/** The last search comes back with the Launcher, even drawn anew. */
let persistedLauncherQuery = "";

const NO_LAUNCHER_WINDOWS: LauncherWindow[] = [];
function pickLauncherWindow(w: DesktopWindowInstance): LauncherWindow {
  return {
    id: w.id,
    appId: w.appId,
    title: w.title,
    minimized: w.minimized,
    payload: w.payload,
    browserUrl: w.browserUrl,
    browserWindowId: w.browserWindowId,
    iconUrl: w.iconUrl,
  };
}

export const Launcher = React.memo(function Launcher() {
  countRender("Launcher");
  // While closed the Launcher only needs `launcherOpen`; window data is
  // selected only when open so window changes don't re-render it.
  const { launcherOpen, windows, mruWindows, focusedWindowId } =
    useWindowManagerSelector((wm) => {
      if (!wm.launcherOpen) {
        return {
          launcherOpen: false,
          windows: NO_LAUNCHER_WINDOWS,
          mruWindows: NO_LAUNCHER_WINDOWS,
          focusedWindowId: null,
        };
      }
      return {
        launcherOpen: true,
        windows: wm.windows.map(pickLauncherWindow),
        mruWindows: wm.mruWindows.map(pickLauncherWindow),
        focusedWindowId: wm.focusedWindowId,
      };
    });
  const { setLauncherOpen } = useWindowActions();

  const [searchQuery, setSearchQueryState] = React.useState(() => persistedLauncherQuery);
  const setSearchQuery = React.useCallback((next: string) => {
    persistedLauncherQuery = next;
    setSearchQueryState(next);
  }, []);
  const [selectedValue, setSelectedValue] = React.useState("");
  const [recentLaunches, setRecentLaunches] = React.useState<string[]>(loadRecentLaunches);
  const [queryHistory, setQueryHistory] = React.useState<string[]>(loadQueryHistory);
  const [historyIndex, setHistoryIndex] = React.useState<number>(-1);
  const inputRef = React.useRef<HTMLInputElement | null>(null);
  const listRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    if (launcherOpen) {
      setHistoryIndex(-1);
      const frame = requestAnimationFrame(() => {
        const el = inputRef.current;
        if (el) {
          el.focus();
          const typed = takeLauncherTypeahead();
          // Typed since Super: it replaces the last search, the caret after it.
          if (typed) setSearchQuery(typed);
          else el.select();
        }
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [launcherOpen, setSearchQuery]);

  const sections = useLauncherSections({
    launcherOpen,
    query: searchQuery,
    recentLaunches,
    windows,
    mruWindows,
    focusedWindowId,
  });

  const openItem = React.useCallback(
    (item: LauncherItem) => {
      const { launchKey } = item;
      // Saved here, not in a state updater: React runs those while it renders.
      if (launchKey) setRecentLaunches(saveRecentLaunch(launchKey, recentLaunches));
      if (searchQuery.trim()) setQueryHistory(saveQueryHistory(searchQuery, queryHistory));
      setHistoryIndex(-1);
      setLauncherOpen(false);
      item.run();
    },
    [queryHistory, recentLaunches, searchQuery, setLauncherOpen],
  );

  const firstItem = sections[0]?.items[0];
  const firstItemValue = firstItem?.value ?? "";
  const itemsByValue = React.useMemo(
    () => new Map(sections.flatMap((s) => s.items.map((i) => [i.value, i]))),
    [sections],
  );

  const prevQueryRef = React.useRef(searchQuery);
  const prevFirstRef = React.useRef(firstItemValue);
  React.useEffect(() => {
    const next = followSelection({
      selected: selectedValue,
      first: firstItemValue,
      previousFirst: prevFirstRef.current,
      queryChanged: prevQueryRef.current !== searchQuery,
      isListed: (value) => itemsByValue.has(value),
    });
    prevQueryRef.current = searchQuery;
    prevFirstRef.current = firstItemValue;
    if (next === null) return;
    setSelectedValue(next);
    // The list keeps its scroll when its items change: back to the top.
    if (next && listRef.current) listRef.current.scrollTop = 0;
  }, [itemsByValue, firstItemValue, searchQuery, selectedValue]);

  // What fits first, the rest once it is drawn: with hundreds of applications
  // the whole list would hold back the launcher, and the first letters typed.
  const [allShown, setAllShown] = React.useState(false);
  React.useEffect(() => {
    // Closed, it is kept for the next time: short again and at its top, once faded out.
    const timer = setTimeout(() => {
      if (!launcherOpen && listRef.current) listRef.current.scrollTop = 0;
      React.startTransition(() => setAllShown(launcherOpen));
    }, launcherOpen ? 120 : 400);
    return () => clearTimeout(timer);
  }, [launcherOpen]);
  const drawnSections = React.useMemo(
    () => (allShown ? sections : firstResults(sections, FIRST_DRAWN_ITEMS)),
    [allShown, sections],
  );

  const { searchHeaderRef, shownListHeight, handleHeaderDragPointerDown, ...grips } = useLauncherFrame({
    listRef,
    launcherOpen,
    setLauncherOpen,
  });

  const onKeyDown = (e: React.KeyboardEvent) => {
    const action = launcherKey(
      {
        key: e.key,
        ctrlKey: e.ctrlKey,
        altKey: e.altKey,
        metaKey: e.metaKey,
        shiftKey: e.shiftKey,
        inField: e.target instanceof HTMLInputElement,
      },
      {
        query: searchQuery,
        history: queryHistory,
        historyIndex,
        onFirst: !firstItemValue || selectedValue === firstItemValue,
      },
    );
    if (action.type === "pass") return;
    e.stopPropagation();
    if (action.type === "keep") return;
    e.preventDefault();
    if (action.type === "select-text") {
      (e.target as HTMLInputElement).select();
    } else {
      setHistoryIndex(action.historyIndex);
      setSearchQuery(action.query);
    }
  };

  return (
    <Command
      shouldFilter={false}
      value={selectedValue}
      onValueChange={setSelectedValue}
      onKeyDown={onKeyDown}
      className="relative w-full"
    >
      <div
        ref={searchHeaderRef}
        data-launcher-drag-header=""
        onDragStart={(e) => e.preventDefault()}
        onMouseDown={(e) => {
          if (
            e.button === 0 &&
            e.target instanceof HTMLInputElement &&
            e.target.selectionStart !== e.target.selectionEnd
          ) {
            e.preventDefault();
          }
        }}
        onPointerDown={handleHeaderDragPointerDown}
        className="cursor-default [&_:is(input,[data-slot=command-input-wrapper])]:cursor-default"
      >
        <CommandInput
          ref={inputRef}
          autoFocus
          placeholder={_("Search or URL")}
          value={searchQuery}
          onValueChange={(val) => {
            setHistoryIndex(-1);
            setSearchQuery(val);
          }}
          onClear={() => {
            setHistoryIndex(-1);
            setSearchQuery("");
            inputRef.current?.focus();
          }}
          completion={completionFor(searchQuery, itemsByValue.get(selectedValue) ?? firstItem)}
          onAcceptCompletion={setSearchQuery}
        />
      </div>
      <CommandList
        ref={listRef}
        style={{ height: `${shownListHeight}px`, maxHeight: `${shownListHeight}px` }}
      >
        <LauncherResults sections={drawnSections} onOpen={openItem} />
      </CommandList>
      <LauncherGrips {...grips} />
    </Command>
  );
});
