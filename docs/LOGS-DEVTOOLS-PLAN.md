# Plan: simplify and unify Logs and DevTools

Status: proposal (no code changed). Scope: `src/ui/apps/console/` (DevTools,
1772 + 422 + 187 lines) and `src/ui/apps/logs/` (Logs, ~240 lines).

## 1. Today

Two apps overlap:

- **Logs** (`apps/logs`, own process): polls the shell's `devlog` ring buffer
  (7 categories, 4 levels), text filter, Verbose switch, watcher count, Pause,
  Clear, Copy, and a button that opens DevTools. Small and clean.
- **DevTools** (`apps/console/ConsoleApp.tsx`), five tabs:

| Tab | What it holds | Lines | Verdict |
|---|---|---|---|
| Infos ▸ Windows | window list, popups, browser windows | ~150 | Keep (unique, used by checks) |
| Infos ▸ Displays | displays + raw descriptors | ~60 | Merge into one "System" view |
| Infos ▸ System Backends | runtime, icon theme, Wi-Fi, audio, battery, MPRIS, GNOME capabilities | ~70 | Cut most; Monitor and About already show hardware |
| Infos ▸ Installed Apps | XDG apps, web apps, user dirs, GNOME panels | ~120 | Cut; App Store and Settings list apps |
| Infos ▸ Settings | every settings file as JSON tree | ~110 | Keep, but as a read-only "State" view (see State) |
| Infos ▸ State | VFS state files | ~230 | Merge with Settings and Storage into one "State" view |
| Infos ▸ Notifications | list + raw JSON | ~70 | Cut raw JSON; keep nothing else (Advanced can send a test one) |
| Infos ▸ Performance | render counts, VFS write counters | ~70 | Keep (AGENTS.md points to it) |
| Apps | start-time and memory per launch mode (native vs module) | 187 | Move to Performance, or drop after the module work settles |
| Advanced | restart, debug mode, remote DevTools, autostart, portals, test tools (USB, notifications, dock badge, folder stack) | 422 | Keep General; trim "Testing" to what the demo checks use |
| Events | in-memory log of console, VFS diff, shell and window events | ~340 | **Redundant with Logs**: remove |
| Storage | localStorage and VFS key browser (demo only) | ~220 | Keep, demo only, folded into State |

Also dead: `ConsoleApp.tsx` imports `evaluateReplCode` and
`InlineCompletionInput` but never uses them (a REPL left behind; the Terminal
app has `piloti-repl.ts`). `console-store.ts` (297 lines) mostly serves that
REPL and the Events tab.

Already elsewhere: Monitor (CPU, memory, swap, processes), About this computer
(version, build, platform, hardware), Settings (themes, Wi-Fi, etc.), Terminal
(`piloti` commands).

## 2. Target

**Two apps, one purpose each:**

1. **Logs** stays the single place for "what happened". It absorbs everything
   useful from Events: window and VFS-diff lines are already `devlog`
   categories (`window`, `vfs`), so Events adds nothing but a second buffer.
   Add: level colours already present, "Copy visible", jump-to-errors, an
   error count badge in the title when errors exist.
2. **DevTools** becomes a small inspector with three tabs instead of five:
   - **State**: Windows, Displays (one line each), Settings and state files,
     and (demo only) Storage. One tree view component shared by all.
   - **Performance**: render counts, VFS counters, app start times.
   - **Advanced**: restart, debug mode, remote DevTools, autostart, and a
     reduced Testing list.

Not one app: the Logs viewer runs in its own process on purpose (it must keep
working when the shell is stuck), and DevTools needs the shell's React
context. A REPL belongs in Terminal, not here.

Redirects: `piloti-devtools`, `piloti-console` and the About dialog keep
opening DevTools; old tab ids (`inspector`, `apps`, `vfs-events`, `logs`,
`storage`) map to the new ones so saved `devtoolsModule` state still loads.

## 3. What goes

Remove: Events tab, the REPL leftovers (imports, `evaluateReplCode`, most of
`console-store.ts`), Installed Apps, System Backends, raw Notifications and raw
descriptors, GNOME capability dump, the "Logs" header button (replaced by the
menu entry). Expected: ConsoleApp.tsx from ~1770 to ~600 lines.

## 4. Suggestions, by priority

1. Delete dead REPL imports and code (zero risk, immediate).
2. Remove Events; make Logs the one log (largest redundancy).
3. Drop Infos sections that About, Monitor and Settings already cover.
4. Merge Settings, State and Storage into one State view with one tree component.
5. Fold the Apps tab into Performance; keep a one-line start-time table.
6. Split `ConsoleApp.tsx` into one file per tab, so each is under 300 lines.
7. Logs: add an error badge and "Copy visible"; keep Verbose and Watchers under a
   "More" menu to clear the toolbar.
8. Fewer Testing tools in Advanced; keep those used by `tests/e2e`.
9. Optional: a `piloti logs` Terminal command reading the same `devlog`.

## 5. Steps (one PR each)

| # | PR | Effort | Risk |
|---|---|---|---|
| 1 | Remove dead REPL code and unused imports; shrink `console-store.ts` | S (1 h) | Low |
| 2 | Remove Events tab; move any missing line type into `devlog` (`window`, `vfs`); migrate saved tab ids | M (3 h) | Medium: check e2e and `window.piloti` uses of console entries |
| 3 | Cut redundant Infos sections (Apps, System Backends, Notifications, raw descriptors) | S (2 h) | Low |
| 4 | Merge Settings, State, Storage into one State view; fold Apps into Performance | M (4 h) | Medium |
| 5 | Split `ConsoleApp.tsx` into per-tab files; locales (fr, es) updated; AGENTS.md and GUIDE.md mention only the new tabs | M (3 h) | Low |
| 6 | Logs polish (error badge, copy visible, toolbar menu) and optional `piloti logs` command | S-M (2-3 h) | Low |

Total about 2 days. Steps 1 to 3 give most of the gain and can ship alone
as v0.11.x patches. Each step needs: `npm run typecheck`, `npm test`, the
locale files, and a check in the demo (Console ▸ Infos ▸ Performance, as
AGENTS.md says). No VM needed until step 2, and only for a final
`try.sh --all` pass.

## 6. Open questions

- Is the Storage tab still used outside the demo? (Assumed demo only.)
- Should "Installed Apps" survive for the module work (app start times)?
- Keep the `piloti-console` command alias after the rename? (Assumed yes.)
