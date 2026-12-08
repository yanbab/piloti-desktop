# Performance release: study

Status: study, 2026-12-08, against `main` at v0.13.0. Read-only analysis of the
code plus the VM measures already in [RESPONSIVE-UI.md](./RESPONSIVE-UI.md)
(section 0). **Nothing new was measured on the VM** (economy mode, no Remote
Control session): every number below marked "target" is to be measured first
(step 0 of the order of work). One code change is included (Q1).

Goals from the request: (1) move out of the main shell process everything that
can leave, the window manager (WM) excepted; (2) Alt-Tab shows its selector in a
single frame, and a window that takes focus appears in a single frame; (3) make
the WM itself cheaper.

Reminder of the measured facts (RESPONSIVE-UI.md section 0): on the VM the
freezes are **paint/raster/composite, not JavaScript** (empty `scripts` in every
long animation frame); idle is clean (0 long tasks in 95 s, ~1 % CPU, no render
storm). VM: 2 cores, no GPU (software SVGA3D), the worst case.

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
| `vfs-watch.ts` fallback | 6 s per folder past 30 watches | full re-list per folder: the only polling that can burst (open: RESPONSIVE-UI Q6) |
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
| A5 | Shorten or make adaptive the 150 ms delay (e.g. 80 ms, or show immediately but with no animation and commit on release before the delay) | XS | selector visible 70 ms earlier; the "tap flashes the switcher" trade-off is the user's call | UX |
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

- **Q2** A3: no `backdrop-filter` on the Alt-Tab panel in software rendering.
- **Q3** A2: Alt-Tab state in its own store.
- **Q4** Snap preview: `transition: all` → `transition: transform, width, height`.
- **Q5** `will-change` only during animations; `contain: paint` on idle windows.
- **Q6** RESPONSIVE-UI Q2/Q3/Q6: coalesce watch events, cap `stat` concurrency,
  raise the 6 s polling threshold.

## 5. Measurable targets and measuring

Measure with Chrome Tracing and the existing tools: Console ▸ Infos ▸
Performance (long tasks, LoAF, render counts), `domicile screenshot`, and a
scripted check over the VM (see `vm-scripted-checks`, CDP 9222).

| Metric | Today (VM) | Target |
|---|---|---|
| Alt-Tab: key → selector painted | not measured; ≥ 150 ms by design | ≤ 1 frame after the delay; ≤ 50 ms total with A5 |
| Alt-Tab step (2nd+ press) → highlight moves | not measured | ≤ 1 frame (16 ms GPU, ≤ 50 ms VM) |
| Focus click/key → window raised and painted | not measured | ≤ 1 frame GPU, ≤ 50 ms VM |
| IPC calls per Alt-Tab step | ~60 (re-grab) + focus | ≤ 2 |
| Re-renders of window surfaces per Alt-Tab step | all windows | 0 (A2) |
| Open 4 Folders windows | frame 1275 ms, 14 long tasks | no frame > 200 ms, 0 long tasks > 100 ms |
| Open folder of 5500 items | task 556 ms | ≤ 100 ms (virtualise, skeleton first) |
| Settings ▸ Wallpapers | frame 670 ms | ≤ 100 ms (small thumbnails, `decoding="async"`) |
| Idle | 0 long tasks / 95 s, ~1 % CPU | unchanged (regression gate) |

First step is a baseline run of the left column with a scripted Alt-Tab and
focus scenario (`performance.mark` around `cycleAltTab`, `commitAltTab`,
`focusWindow`, plus a `PerformanceObserver` on `long-animation-frame`).

## 6. Proposed order of work

1. **Baseline** (0.5 day, needs a VM session): the scenario above, a Chrome
   Tracing capture of Alt-Tab and of opening 4 Folders windows. Decides A3/A7.
2. **Alt-Tab/focus** (1–2 days): Q1 (done), A3, A2, A4, A7, then A6; decide A5
   with the user.
3. **Paint cost in the WM** (2 days): section 3 (blur off during drags and in
   software rendering, `will-change`/`contain`, unmount idle windows).
4. **Folders as a module by default** (E1) once the drag-out checks pass; Settings
   wallpapers thumbnails (E2).
5. **Data layer**: batched list+stat (E4), thumbnail worker (E3), watch
   coalescing (Q6).
6. **Regression gate**: a render-count/long-task check in the scripted VM check
   and the demo's e2e; record the table of section 5 in the release notes.
7. Upstream request (A8) written in parallel, no dependency.

Decisions for the user: the 150 ms Alt-Tab delay (A5); blur off on software
renderers (look change on the VM only); whether Settings should become a module.
