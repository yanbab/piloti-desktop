# Performance release: study

Status: study, 2026-12-08, against `main` at v0.13.0, with a baseline measured
on the VM the same day (section 0). The analysis in sections 1 to 3 was written
from the code before those measurements: where they disagree, section 0 wins.
One code change is included (Q1).

Goals from the request: (1) move out of the main shell process everything that
can leave, the window manager (WM) excepted; (2) Alt-Tab shows its selector in a
single frame, and a window that takes focus appears in a single frame; (3) make
the WM itself cheaper.

Earlier measured facts (section 7): on the VM the freezes seen there are
**paint/raster/composite, not JavaScript**. VM: 2 cores, 2.4 GB, graphics
through VMware SVGA3D.

## 0. Baseline on the VM (2026-12-08)

### Method

- Shell of this branch (v0.13.0 plus Q1), 1440x900, scale 1, `piloti` theme with
  "more transparency" on, so the switcher has `blur(22px) saturate(1.6)`.
- A throwaway in-page harness (not committed) called the window manager's own
  `cycleAltTab` and `commitAltTab`, so the compositor key hop is not included
  except in the "real keys" line. Blur off was a `backdrop-filter: none`
  override on the switcher only.
- "Drawn" is the second animation frame after the action. It is an in-page
  proxy, not the page flip, and it does not see GPU work done by the host.
- Run A: 2 windows (2 apps). Run B: 6 windows (6 apps). 18 samples per cell,
  blur on and off alternated; medians in ms.

### Alt-Tab and focus

| | A, blur | A, no blur | B, blur | B, no blur |
|---|---|---|---|---|
| First Tab → switcher drawn (150 ms delay included) | 166 | 166 | 173 | 173 |
| Second Tab (shows at once) → switcher drawn | 15 | 14 | 39 | 32 |
| Further Tab → highlight drawn | 17 | 13 | 25 | 25 |
| Alt released → focused window drawn | 18 | 17 | 95 | 89 |
| Quick tap → focused window drawn | 16 | 12 | 117 | 110 |
| Frame time while the highlight moves every frame | 15.5 | 15.1 | 34 | 31 |
| CPU meanwhile, GPU process (% of one core) | 47 | 47 | 36 | 32 |
| CPU meanwhile, shell renderer | 55 | 56 | 105 | 105 |

Switcher open and still: GPU process 4 to 10 %, shell about 0 %, with or without
blur.

Real keys (`domicile key alt+Tab`, run A, 12 taps): the shell gets the shortcut
22 ms after the command starts (the command itself takes 15 ms), and the window
is drawn at 61 ms (p90 70).

### Re-renders from the shared window state

- Each further Tab: `AltTabSwitcher` 1, `AppModuleSurface` 2,
  `BrowserTabsSurface` 2 renders. `WindowManager` does not re-render. The DOM is
  updated 4 to 5 ms after the call, for all of it together.
- Each commit: `WindowManager` 2, `AppModuleSurface` 4 to 6,
  `BrowserTabsSurface` 2 to 4, `MenuBar` 2 to 6, and in run B `Dock` 1.
- Commit to switcher hidden in the DOM: 5 ms in run A, 55 ms in run B.

### Idle CPU

Installed 0.13.0, 4 windows including Monitor, no input, 90 s, % of one core:
shell renderer 0.06, GPU process 3.2, engine main process 0.6, compositor 0.6,
one app module renderer 4.4 (most likely Monitor), the other modules 0.0. All
processes of the machine together: 9.8.

### What it means

- **The blur is not the bottleneck on this VM**: at most 7 ms on the first draw,
  3 ms per frame, no clear CPU difference. A3/Q2 is not worth a look change.
- `isSoftwareRendering()` is **false** here (renderer: "ANGLE (VMware Inc.,
  SVGA3D...)"), so a guard on it would not apply to this VM. llvmpipe or
  SwiftShader machines were not measured.
- **The focus commit is the cost that grows with windows** (18 → 95 ms from 2 to
  6 windows, much of it before the DOM is updated): A6 and the re-renders of
  the commit come first.
- A2 can save a few ms per Tab at most (4 to 5 ms is the whole update).
- The 150 ms delay stays (decided 2026-12-08).

## 0b. What was done (2026-12-08)

| Item | State |
|---|---|
| Q1, A6, commit re-renders | done: unchanged windows keep their object, frames and views are memoised, `focusWindow` is stable and raises an app's windows in one update |
| A2 / Q3 | done: Alt-Tab state in its own store |
| A4, A7 | done: the switcher stays laid out (`visibility`, `contain: strict`), icons decoded ahead |
| Menu bar overflow | done (not in the study): a set of menus seen before is not measured before painting; it was the largest JavaScript cost of a switch in a profile |
| Q4 | done. Q5 (`will-change`) was already only during drags; `contain: paint` would clip the resize handles |
| E1 | done: Folders runs on its own by default on Linux |
| E2 | wallpaper tiles already used the system thumbnailers; Settings itself did not move (no module entry) |
| E3 | no worker: native base64 where the engine has it |
| Q6 | 128 folder watches before polling (was 30); events were already coalesced, link `stat` already capped |
| Idle CPU | Monitor's memory bars no longer animate on each sample (needs a `.deb` to measure) |
| E4, unmounting idle windows, blur off in drags | not done: little to gain, or app state would be lost |
| A8 | draft in `_docs/_REPORTS/04-domicile-alt-tab.md` |

VM, same day, instrumented builds of `main` and of this work, five runs each
alternated, 18 switches per run; median of the runs in ms. The VM had a load of
about 2 on 2 cores and single runs vary by 30 ms.

| | before, 2 / 6 windows | after, 2 / 6 windows |
|---|---|---|
| Alt released → switcher gone from the DOM | 47 / 44 | 41 / 39 |
| Alt released → second animation frame | 53 / 58 | 64 / 67 |
| Quick tap → second animation frame | 57 / 74 | 57 / 56 |
| Further Tab → highlight drawn | 30 / 28 | 30 / 29 |

**No clear gain in drawn time on this VM.** The 18 → 95 ms of section 0 did not
show with these windows, on `main` either. What did drop is the work: a Tab
redraws the switcher only, a focus change two window frames and no window
content, and in a profile of the demo at 4x CPU throttling React's share of a
switch went from 558 to 394 ms.

## 0c. First opening of the Overview (2026-12-08)

It was slow only the first time because the Overview was `React.lazy`: React 19
holds what a Suspense fallback reveals for 300 ms. It is now imported directly
(#118). The lock screen, power dialog, About and on-screen keyboard are still
lazy and so still pay it once.

VM, three module windows, instrumented builds of the commit before #118 and of
#118, five shell loads each, alternated; medians in ms, first / second opening.

| click on the desktop dots → | before | after |
|---|---|---|
| Overview in the DOM | 315 / 18 | 28 / 21 |
| second animation frame | 353 / 36 | 44 / 35 |

In the web demo (production build, four windows, three runs) the first opening
went from 311-358 ms to 15-57 ms.

## 0d. Stalls again, on v0.30.0 + 32 commits (2026-12-13)

VM, 1280x800, from Devtools ▸ Rendu (the shell's stall list). Two rounds, except
the last two rows; worst frame in ms, first / second round.

| Scenario | Worst frame | Before |
|---|---|---|
| Launcher opened 5 times | 627 / 234 | not measured |
| Overview opened 3 times | 1147 / 536 | not comparable |
| Settings ▸ Wallpaper opened | 1334 / 564 | 670 |
| One Folders window | 300 / 162 | not measured |
| 4 Folders windows in a row | 279 | 1275 |
| Alt-Tab 10 times, 9 windows | 331 | not comparable |

- The stall list named no script. That does not mean painting: on `domicile://`
  pages the engine never names one (checked with loops of 210 and 230 ms: no
  script in the frame's entry, but a long task of the right length). The list
  now shows the main thread's time, from the long tasks.
- The engine logged one screen refresh that never finished within 1000 ms during
  these runs: the worst values may include it.
- Folders window on screen with its names: 1.4 to 1.6 s for 2 files, 2.2 to
  2.8 s for 5,000. Most of it is starting the window's process.
- Idle with one window: shell and GPU process under 1 % of a core together.
- Memory used: 1.2 GB with one window, 1.7 GB with 9 (2.4 GB in all).

### First openings, corrected

Frame by frame inside the page, after a reload of the shell, no window open;
worst frame in ms, lowest to highest. Three rounds before, four after, not
alternated.

| | First opening, before | After | Next opening, before | After |
|---|---|---|---|---|
| Launcher | 113 to 207 | 58 to 75 | about 50 | 45 to 49 |
| Settings ▸ Wallpaper | 311 to 517 | 68 to 130 | 79 to 166 | 51 to 133 |
| Overview (not changed) | 36 to 88 | 31 to 60 | 18 to 37 | 18 to 22 |

- Launcher: the first opening built its whole list. It is now built 5 s after the
  applications are known, when the shell is idle.
- Wallpaper: three online pictures were loaded 2400 px wide for tiles of 150 px
  (170 to 410 ms each to decode in the demo, processor slowed 4 times). The tiles
  now ask for 480 px.
- Overview with 4 Folders windows: 122 to 179 ms the first time, 57 to 114 next.
  The 1147 ms above did not come back.

## 0e. Opening an app window (2026-12-13)

VM, home folder (9 items), from the click on the Dock to the folder's items on
screen. Median of 9 openings after a first one, timed inside the page; a round
varies by 20 % from one run to the next.

| | v0.31.0 | After |
|---|---|---|
| Items on screen | 1556 to 1766 ms | 1064 ms |
| File and process calls while opening | 620 | 130 |

- Each app read the whole icon theme (400 folders) for its 100 interface icons,
  again on every settings change and every minute. The shell now leaves them in
  `~/.cache/piloti/symbolic-icons.json`; an app scans only without that file.
- Folders scanned it a second time to list the applications, whose files it also
  read before showing anything: later now, and without icons.
- App icons come from the shell's index (`openXdgIconThemeIndex`).
- The folder is asked for while the settings are read (`prepare` in
  `app-module-host.ts`): asked after the first drawing, its answers waited for
  that drawing to end (200 ms). It is now in the first frame.
- Sound, Wi-Fi, Bluetooth and zod are out of Folders' code (1109 to 978 KB).

On a quieter VM the same code takes about 650 ms (24 openings): 260 until the
page runs its first line, 120 to 200 to load the code, 100 for settings and folder,
150 to draw. Compare only rounds run one after the other.

Tried next, not kept:

- Less code: reading the 978 KB takes 15 ms, running it 8, compiling it 100.
  It is mostly React, menus and drag and drop, needed at once; moving the list
  view and menus out would save 10 to 15 ms.
- Reading settings and folder while the code loads: 648 to 622 ms (two rounds
  each, alternated). Loading then takes 60 ms longer, with 2 processors.

The rest is starting a process and a page, so **a Folders window is kept ready in
advance** (`platform/shared/spare-module.ts`), drawn on the home folder and
hidden: about 290 ms from the click to the content (26 openings) instead of 650.
It takes 65 to 110 MB, and none is kept with less than 600 MB available. It
starts 15 s after the session, then 4 s after each one taken. Most of what is
left is the engine giving the page its size: between being shown and being
resized the page waits 180 to 300 ms with no long task (5 openings), then draws
in 70 to 115.

## 1. What runs in the main shell process

One renderer, one main thread, for: menubar, dock, launcher, overview, Alt-Tab,
notifications, desktop icons, the WM, the Wayland/webview/module surface hosts,
and every app whose `run-in` is `shell`.

Defaults (`core/windows/run-mode.ts`): on Linux `applications`, `images`,
`monitor`, `terminal`, `texts` already run as modules; `logs` always. **Still in
the shell: Folders (`files`), Settings, Calculator, Selfies, Console/DevTools
panes, Login.** Apps are `React.lazy` chunks, so an unused app costs nothing
until opened. The demo's frames are not processes: nothing to gain there.

Timers and polling found (`setInterval`): all are cheap or scoped.

| Where | Rate | Cost / verdict |
|---|---|---|
| `SettingsContext` clock | 60 s | negligible |
| `capture-activity.ts` | 1 s, only while a camera/mic track is live | negligible |
| `vfs-watch.ts` fallback | 6 s per folder past 30 watches | full re-list per folder: the only polling that can burst (open: Q6) |
| Lock screen, session lock countdown | 1 s, locked only | negligible |
| Settings Sharing / System panes | 3 s, only while the pane is open | cheap, but IPC each tick |
| Console Performance panel | while open | debug only |
| Module apps (`module-app.tsx` look refresh) | 60 s | in the module's own process |

So there is **no idle polling worth moving**. What costs is work triggered by a
user action. Ranked candidates to move out of the shell (cost = CPU/jank in the
shell thread when used; gain = what the shell stops paying):

| # | Candidate | Cost today | Move to | Effort | Gain |
|---|---|---|---|---|---|
| E1 | **Folders** (largest list/paint surface: 4 windows = 1.3 s frame, 5500 items = 556 ms task) | high | module by default on Linux (code exists: `FilesHost`; blocked on drag-out validation on the VM) | S (flip default) after VM test | high |
| E2 | **Settings** (wallpaper grid: 670 ms frame of decode+raster) | high when on Wallpapers | module (needs an iframe entry + `run-mode` line) | M | high for that pane, none otherwise |
| E3 | Thumbnail byte work (`addPngTextChunks`, md5, base64) | medium, per thumbnail | a same-origin file Worker (loads under `domicile://`, VM-verified) | M | medium; also fixes jank when scrolling image folders |
| E4 | `vfs.list` with one `stat` IPC per symlink | medium on big dirs | batched list+stat (one `processes.run` or helper) | M | medium |
| E5 | Calculator, Selfies | low | module (they are `ISOLATABLE`) | S | low: each module costs a renderer (RAM) and 35–150 ms IPC; keep in shell |
| E6 | Browser tab strip/chrome | n/a | stays: web tabs are already `<webview>` = own process | | |
| E7 | Menubar, dock, launcher, overview, Alt-Tab, desktop icons | low CPU, but they **are** the compositor UI | cannot leave (they need the same page as the WM) | | |

Rule of thumb for the release: a module pays off only for apps that paint a lot
or hold big data (Folders, Settings wallpapers, Images, Texts). Everything
small stays in the shell, because a module also costs memory (one renderer
each) and a 35–150 ms IPC for every shell interaction.

Workers cannot touch DOM/React, so they only help E3 and parsing; the engine
paint cost (the real culprit on the VM) is only reduced by fewer/lighter layers
(section 3) or by putting heavy UIs in their own renderer (E1, E2).

## 2. Alt-Tab and focus in one frame

Today (`use-alt-tab.ts`, `AltTabSwitcher.tsx`, `WindowsContext.tsx`
`focusWindow`, `useGlobalShortcuts.ts`):

1. The compositor grabs Alt+Tab and sends a `shortcut` event: **one IPC hop**
   before any JS runs (fixed cost, outside our code).
2. Handler calls `piloti.windows.focusShell()` (an IPC call, awaited by nothing
   but ordered before the render), then `cycleAltTab`.
3. **First press only arms a 150 ms timer** (`ALT_TAB_SHOW_DELAY_MS`) so a quick
   tap switches without flashing the switcher. This is deliberate, and is the
   main reason the selector is not "in one frame": by design it appears ≥ 150 ms
   after the key. A second press shows it at once.
4. Showing it flips `hidden` → `flex` on an always-mounted tree that uses
   `ui-material-menu`, i.e. **`backdrop-filter: blur(...) saturate(180%)`**
   (`styles/components/window.css`). In software rendering the first frame has to
   blur the full backdrop area: probably the largest per-frame cost.
5. The switcher state lives in the **same context value as the window list**:
   every Tab press changes `altTabIndex`, which rebuilds the whole `WindowsContext`
   value. Components using `useWindowManager()` (not the selector) re-render on
   each press: `WebViewSurface`, `AppModuleSurface`, `BrowserTabsSurface`
   (one instance per window), `Overview`, Console `WindowsSection`.
6. **`commitAltTab` changes identity with `altTabIndex`**, and the global
   shortcuts effect depended on it (and on `focusedWindowId`, `closeWindow`…):
   each Tab press and each focus change did `ungrab` + `grab` of ~30 chords =
   ~60 IPC calls, on the very path where the user is holding Alt. **Fixed in
   this PR (Q1).**
7. Commit: one `focusWindow` per sibling window of the app, each doing
   `setFocusedWindowId`, `setMruIds`, `patchWindow`, plus for Wayland a
   `piloti.windows.focus` IPC. A window coming from another workspace also
   triggers `updateSettings({activeWorkspace})` (settings write + workspace
   transition).
8. Focusing a minimized or `data-deferred` window mounts its subtree
   (`use-workspace-reveal`, `revealedIds`): the first frame can include style,
   layout and paint of the whole content. Windows on other workspaces are
   `invisible` but stay mounted.
9. The icons: `AppSquircleIcon` takes `iconUrl` from `getAppIconUrl`; first
   display of an icon not yet decoded costs a decode in that frame.

Options, ranked by cost vs gain:

| # | Fix | Effort | Expected | Risk |
|---|---|---|---|---|
| A1 | Q1 (done): grab chords once per lock state | done | removes ~60 IPC/step and a possible missed `shortcutrelease` while re-grabbing | low |
| A2 | Move Alt-Tab state out of the WM context value into its own store (as `createSelectorStore`), so a Tab press re-renders only the switcher | S | removes N window-surface re-renders per press | low |
| A3 | Replace `backdrop-filter` by a solid/translucent fill on the switcher when `isSoftwareRendering()` (already used for animations), or always: it is an overlay of 72 px tiles | S | likely the biggest first-frame saving on the VM | low (look change on VM only) |
| A4 | Keep the switcher mounted with `visibility`/`contain: strict` + `content-visibility: auto` instead of `display: none`; pre-decode icons (`decoding="sync"` / preloaded `Image`) when the window list changes, not on show | S | first show = style recalc only | low |
| A5 | ~~Shorten or make adaptive the 150 ms delay~~ **Refused (2026-12-08): the delay stays** | | | |
| A6 | `focusWindow`: batch the setStates in one update, skip `clampWindowBounds`/`updateSettings` when nothing changed, and call `piloti.windows.focus` before React state (the IPC is the longest leg) | M | focus visible one frame earlier | medium (ordering with z-order) |
| A7 | Switcher in its own surface/layer (`will-change`, `contain: paint`) so showing it does not repaint the windows below | S | cuts raster to the overlay only | low |
| A8 | Ask Domicile (report `domicile-*.md`) for a compositor-side switcher or for the key event carrying the window list (removes the IPC hop and `focusShell`) | L | a true one-frame switch | upstream |

"One frame" budget: 16.7 ms at 60 Hz. On the VM software renderer only A3+A7
bring it near; on a GPU machine A1+A2+A4 should be enough. Measure before and
after (section 5).

## 3. The WM itself

Read from `WindowManager.tsx` and `WindowsContext.tsx` (2194 lines, one value):

- **Mounted-but-hidden windows.** Every window of every workspace stays mounted,
  hidden by CSS (`invisible`, `data-deferred`). `content-visibility`-style
  skipping exists for `data-deferred`, but heavy subtrees (Folders tree, Settings
  panes) keep their React state, listeners (vfs watches) and layers. Unmount the
  body of windows idle on other workspaces for more than N seconds (keep the
  surface for webviews/modules, which must not reload).
- **Layers.** Each window has `transform` + `transition: transform` and
  `contain: layout style`; the surfaces are portals. Add `contain: paint` to
  window roots that are not animating, and `will-change: transform` only while
  moving/scaling (permanent `will-change` makes every window a GPU layer: costly
  with software compositing).
- **backdrop-filter.** Windows with vibrant sidebars, menus, menubar, dock,
  control panel, snap preview (`backdrop-blur-sm` with `transition-all`), find
  bars: each is a full-region blur per frame while anything behind it changes.
  Candidates: no blur while a drag or the workspace transition runs; no blur at
  all when `isSoftwareRendering()`.
- **State.** One context value (`WindowsContext`) with ~80 fields and a long
  `useMemo` dependency list, changed by focus, MRU, z-order, Alt-Tab, geometry.
  `useWindowManagerSelector` already exists and `WindowManager` uses it; the
  remaining `useWindowManager()` callers (section 2.5) should move to it. Split
  out the fast-changing parts: Alt-Tab (A2), `focusedWindowId`+`zIndex`, MRU.
- **Focus path.** `focusWindow` depends on `combinedWindows`, so its identity
  changes with any window change and re-subscribes every effect that lists it
  (the shortcuts effect was one: fixed). Read windows through a ref inside the
  callback, as `focusWindowRef` already does for one caller.
- **Drag/resize.** Uses `startPointerDrag` (rAF-based, direct style writes?
  to verify in `ui/dnd/pointer-drag.ts`); verify that a drag does not re-render
  `WindowManager` per move and that the snap preview (`transition-all`,
  blur) does not trigger layout; commit geometry to state and the `.ini` only on
  release (the AGENTS rule: throttle writes).
- **Animations.** Window open/close/minimize use `transform` only (good, GPU
  friendly). The workspace transition snapshots? to check; keep it opacity or
  transform only.
- **Wayland surfaces.** `<app app-id>` elements are placed by the shell; each
  geometry change is an IPC to the compositor. Coalesce to one per frame.

## 4. Quick wins

Done in this PR:

- **Q1**: `useGlobalShortcuts` no longer ungrabs/grabs ~30 chords each time its
  listeners change (every focus change, every Alt+Tab step). Chords are grabbed
  once per lock state; listeners keep re-subscribing (cheap, local).

Safe to do next (each < 1 day, isolated, not in this PR):

- ~~**Q2** A3: no `backdrop-filter` on the Alt-Tab panel in software rendering.~~
  Dropped for now: no meaningful gain measured (section 0).
- **Q3** A2: Alt-Tab state in its own store.
- **Q4** Snap preview: `transition: all` → `transition: transform, width, height`.
- **Q5** `will-change` only during animations; `contain: paint` on idle windows.
- **Q6** Raise the 6 s watch polling threshold or use mtime checks (watch events
  are already coalesced at 100 ms and `stat` runs 16 at a time).

## 5. Measurable targets and measuring

Measure with Chrome Tracing and the existing tools: Console ▸ Infos ▸
Performance (long tasks, LoAF, render counts), `domicile screenshot`, and a
scripted check over the VM (see `vm-scripted-checks`, CDP 9222).

| Metric | Today (VM) | Target |
|---|---|---|
| Alt-Tab: first Tab → selector painted | 166 to 173 ms (150 ms delay) | ≤ 1 frame after the delay |
| Alt-Tab step (2nd+ press) → highlight moves | 17 to 25 ms | ≤ 1 frame (16 ms GPU, ≤ 50 ms VM) |
| Focus click/key → window raised and painted | 18 ms (2 windows), 95 ms (6 windows) | ≤ 1 frame GPU, ≤ 50 ms VM |
| IPC calls per Alt-Tab step | ~60 before Q1 (read from the code) | ≤ 2 |
| Re-renders of window surfaces per Alt-Tab step | 4 (2 module windows) | 0 (A2) |
| Open 4 Folders windows | frame 1275 ms, 14 long tasks | no frame > 200 ms, 0 long tasks > 100 ms |
| Open folder of 5500 items | task 556 ms | ≤ 100 ms (virtualise, skeleton first) |
| Settings ▸ Wallpapers | frame 670 ms | ≤ 100 ms (small thumbnails, `decoding="async"`) |
| Idle | 0 long tasks / 95 s, ~1 % CPU | unchanged (regression gate) |

The Alt-Tab, focus and idle rows were measured on 2026-12-08 (section 0); the
Folders and Settings rows are from section 7.

## 6. Proposed order of work

1. **Baseline**: done for Alt-Tab, focus and idle (section 0). A Chrome Tracing
   capture and the 4 Folders windows scenario are still to do.
2. **Focus, then Alt-Tab** (1–2 days): Q1 (done), A6 and the commit re-renders
   first, then A2, A4, A7.
3. **Paint cost in the WM** (2 days): section 3 (blur off during drags and in
   software rendering, `will-change`/`contain`, unmount idle windows).
4. **Folders as a module by default** (E1) once the drag-out checks pass; Settings
   wallpapers thumbnails (E2).
5. **Data layer**: batched list+stat (E4), thumbnail worker (E3), watch
   coalescing (Q6).
6. **Regression gate**: a render-count/long-task check in the scripted VM check
   and the demo's e2e; record the table of section 5 in the release notes.
7. Upstream request (A8) written in parallel, no dependency.

Decided on 2026-12-08: the 150 ms Alt-Tab delay stays. Still open: whether
Settings should become a module. Blur off on software renderers needs a measure
on such a machine before it is worth asking again.

## 7. Freezes, workers and process architecture (earlier study, 2026-12-06)

Measured on the VM (2 cores, 2.4 GB, SVGA3D, Chrome 160), the worst case:

- **Freezes: rendering or our own code, case by case.** This study concluded
  "rendering, not JavaScript" from empty `scripts` lists, which proves nothing
  here (see 0d). Only the long tasks tell: none for the wallpapers, so images
  there; many for the Folders cases, so work on the main thread. Style and
  layout took at most 135 ms.
  - 4 Folders windows opened in a row: frame 1275 ms, 14 long tasks (max 293 ms).
  - Settings ▸ Wallpapers: frame 670 ms, no long task: decode and raster of images.
  - Folder of 5500 items: 7 long tasks (max 556 ms), frame 692 ms on open.
- Idle is clean (0 long tasks in 95 s with 5 windows, ~1 % CPU, no render storm).
- Modules are `<webview>`s with their own renderer: a freeze in one does not
  freeze the shell. Built-in apps in the shell share its one main thread.
- Workers: a same-origin file Worker loads under `domicile://`; `blob:`/`data:`
  workers are refused by the CSP; the host API (`piloti`) in a worker is not
  checked. DOM, layout and React are main-thread only: workers fit CPU work
  only (PNG chunks, md5, base64 in `platform/native/thumbnailer.ts`, parsing,
  sorting, search). `SharedWorker` is useless (modules have their own origin).
  `scheduler.yield` and `OffscreenCanvas` exist.
- A helper daemon doing batched list+stat, thumbnails and `/proc` sampling would
  remove thousands of small IPC calls, but is the heaviest option to ship.

Already in place: `content-visibility`/`contain` on windows and thumbnail tiles,
watch events coalesced at 100 ms, symlink `stat` capped at 16 in flight, system
thumbnailers (2 at once), stall monitor (`core/util/stall-monitor.ts`).
Not used anywhere: `startTransition`, `useDeferredValue`, Workers.

Rules to keep: no task over 50 ms (yield or chunk); coalesce system updates
(watch, dconf, windows) and apply them as transitions; virtualise long lists;
one IPC call per user-visible operation (batch `stat`); bytes parsing goes to a
worker; heavy apps run as modules once their drag and drop works.

Still to do, by value:

1. Fewer and lighter layers and smaller wallpaper thumbnails
   (`decoding="async"`), unmount off-screen window bodies (sections 3 and 4).
2. Open big folders progressively: virtualise, skeleton first.
3. `startTransition`/`useDeferredValue` for listing results, search filters,
   overview and launcher results.
4. A data worker (`src/core/workers/`), first for the thumbnailer; first spike
   must answer whether the host API is reachable from a worker.
5. Batched list+stat host call; a render-count test for MenuBar/Dock while
   opening a folder of 5000 files.
6. Upstream (`_docs/_REPORTS/`): host API in workers, `worker-src` in the
   shell CSP, per-window renderer CPU stats.
