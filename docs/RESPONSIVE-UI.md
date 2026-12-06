# Responsive UI: freezes, workers and process architecture

Status: investigation (read-only), 2026-12-06, against `main` at v0.11.18.
Nothing was measured on the VM (no Remote Control session, economy mode): the
causes below come from reading the code and are hypotheses to confirm with the
tooling in step 0.

## 0. VM measurements (2026-12-06) - they change the ranking

Full report on the Mac: `piloti-docs/architecture/VM-MEASURES.md`. VM: 2 cores,
2.4 GB RAM, VMware SVGA3D (no real GPU), Chrome 160: a worst case.

- **The freezes are rendering, not JavaScript.** Every long-animation-frame had
  an empty `scripts` list; time is in paint/raster/composite (style+layout <= 135 ms).
  A Worker cannot help with that (no DOM).
  - 4 Folders windows opened in a row: frame 1275 ms, 14 long tasks (2.0 s, max 293 ms),
    event-loop lag up to 444 ms.
  - Settings > Wallpapers: frame 670 ms, `blockingDuration` 0, 0 long tasks:
    decode + raster of wallpaper images.
  - Folder of 5500 items: 7 long tasks (max 556 ms), frame max 692 ms on open.
- Idle is clean: 0 long tasks over 95 s with 5 windows, ~1% CPU.
  React render counts show no render storm (MenuBar 128, Dock 46, Launcher 19).
  So section 2 causes 1 (render storms) and 4-5 (polling) are NOT confirmed.
- Built-in apps live in the shell page: one main thread for menubar, dock and apps.
- Workers: a same-origin file Worker loads under `domicile://`; `blob:`/`data:`
  workers are refused; `scheduler.yield`, `OffscreenCanvas` exist (the VM also
  reported `crossOriginIsolated`/`SharedArrayBuffer`: re-check, the older note said none).
  Not checked: `piloti` inside a worker.
- Thumbnails: `thumbnailer.ts` already uses the system `*.thumbnailer` files
  (max 2 at once, `timeout 20`). The VM has none installed (so thumbnails fail
  there); the JS side (`md5Hex`, PNG chunks, data URL) is unmeasured.

**Revised priorities:** (1) cut paint/raster cost: fewer and smaller layers,
`content-visibility`/`contain`, unmount (not just hide) off-screen windows,
downscaled images for wallpapers (`decoding="async"`, small thumbnails, no
full-size decode), avoid heavy blur/shadow/backdrop-filter; (2) open windows
progressively (virtualise 5500-item folders, show a skeleton first); (3) run
heavy apps as modules (own renderer = own paint pipeline); (4) next measure:
a Chrome Tracing capture while opening a window to split paint vs layers vs GPU.
Workers stay useful only for the thumbnail byte work.

## 1. Where the stack stands

- Domicile = Chromium as Wayland compositor; the shell is one web page
  (`domicile://shell/`) = **one renderer, one main thread** for the menubar,
  dock, launcher, overview, window manager, notifications, desktop icons and every
  app that runs "in shell" (Folders, Settings, Texts, ... are in the shell by
  default; only Terminal, System Monitor, ... run as separate modules).
- Each module is a `<webview>` with its own renderer process (own main thread):
  a freeze inside a module does not freeze the shell. This is already the best
  isolation tool the stack has.
- All system access (`piloti.vfs`, `processes.run`, D-Bus) is async IPC to the
  Domicile host (35-150 ms round trip measured on the VM, see ARCHITECTURE.md).
  IPC itself does not block the main thread, but **the code that handles the
  results does**: JSON/INI parsing, PNG chunk rewriting, React renders.
- Known constraints from the docs: CSP `script-src 'self' 'wasm-unsafe-eval'`
  (no `eval`, no inline script, so no `blob:` workers unless `worker-src` is
  added), no `SharedArrayBuffer` (no cross-origin isolation in the VM).

## 2. Likely causes of whole-UI freezes (ranked)

Because the shell is one thread, any long task anywhere freezes everything,
including the menubar clock and the dock. Ranked by likelihood x impact:

1. **Render storms in the shell page.** Many contexts feed one tree
   (`DesktopStateProvider` nests settings, backends, windows, apps). Selectors
   and memoisation exist, but `startTransition` / `useDeferredValue` are used
   nowhere (0 hits), so every update is urgent. A burst (dconf signals, window
   list change, `watch` events) renders synchronously. BUGS.md already records
   one such case ("hundreds of rows with a menu each made every state change
   slow").
2. **Big folder listings in Folders / Desktop in the shell.** `vfs.list`
   (`platform/native/vfs.ts`) does `readDir`, then one `stat` IPC per symlink
   with `Promise.all`; a folder of thousands of entries issues thousands of
   concurrent IPC calls and then builds the whole result at once. Grids and the
   tree use `@tanstack/react-virtual` in places (`icon-grid`, `folder-tree-view`),
   but Query invalidation after a watch event re-lists and re-renders whole folders.
3. **Thumbnails and wallpapers on the main thread.** `thumbnailer.ts` reads the
   PNG bytes, rewrites PNG text chunks (`addPngTextChunks`, `pngTextChunks`),
   base64-encodes data URLs: pure CPU on the main thread for each thumbnail
   (concurrency limited to 2 subprocesses, but the byte work is not). Wallpaper
   grids in Settings multiply it.
4. **Watch hub fallback polling.** `vfs-watch.ts`: past 30 watches the hub
   polls each extra folder every 6 s (`listener(null)` = full re-list). With a
   deep Folders tree, many windows or the Desktop, this turns into a periodic
   burst of re-lists. Also 1 s polls: `capture-activity.ts`, lock screen.
5. **Process sampling by IPC fan-out.** `system-stats.ts` reads
   `/proc/<pid>/stat` for every pid with one `vfs.readText` IPC each, then
   parses on the thread that asked. In a module that is fine (own renderer); if
   Monitor is switched to run in the shell it is hundreds of calls per second.
6. **Contract / startup work.** Startup (catalog, `.desktop` scans, icon
   theme) is already profiled (`startup-profile.ts` counts long tasks over 50 ms)
   but only for the first seconds.
7. **Compositor-side stalls (not JS).** The shell page is also the compositor's
   UI: a blocked main thread delays input routing and window moves. Out of
   our code's reach, so keep the main thread free.

Not found: synchronous exec/fs (everything is async), `alert`-style blocking
calls, or any Worker today (`new Worker` has 0 hits).

## 3. Can workers help here? Limits

| Tool | Possible in Chromium | In this stack / limits |
|---|---|---|
| Dedicated Web Worker | Yes | Good for pure CPU: parsing, PNG chunk work, sorting/filtering big listings, search, `.desktop`/ini parsing, diffing. No DOM, no React. The Domicile bridge (`piloti.vfs`, processes) is injected in the page and almost certainly **not** in workers (verify): the worker would receive bytes/strings via `postMessage` (transfer ArrayBuffers) and return parsed results. Worker script must be a same-origin file: `blob:` is blocked by the CSP. Verify that `domicile://` serves worker files. |
| SharedWorker | Yes (Chromium desktop) | Could share one data layer between the shell and module webviews only if they share an origin; modules have **their own origin/storage**, so no. Not useful here. |
| SharedArrayBuffer | No | Not available (no cross-origin isolation). Use transferable ArrayBuffers instead. |
| OffscreenCanvas | Yes | Only for image decode/resize/blur in a worker (`createImageBitmap` + `OffscreenCanvas`): replaces the thumbnailer's main-thread byte work and wallpaper previews. No help for DOM rendering. |
| Moving rendering off-thread | No | DOM, CSS layout and React render are main-thread only. React concurrency (transitions, Suspense, `useDeferredValue`) only time-slices, it does not parallelise. |
| Separate renderer per heavy module | Yes, already the module model | Real parallelism and crash isolation for the heavy UI itself. Costs: memory per renderer, 35-150 ms IPC for shell interaction, drag/drop complexity (see Folders notes). |
| Backend process (helper daemon) | Yes | A small native/Bun/Node service doing listing, thumbnails, indexing, /proc sampling, exposing one batched call over a socket or D-Bus. Removes thousands of tiny IPC calls and all parsing from any renderer. Heaviest to build and ship in the `.deb`; best payoff for Folders/Monitor. |
| `requestIdleCallback`, `scheduler.postTask`, `scheduler.yield()` | Yes (recent Chromium) | Cheap way to chunk long tasks and prioritise input over background work. Check the engine's Chromium version before relying on `scheduler.yield`. |
| `content-visibility`, `contain` | Yes | CSS-side cost cut for off-screen windows (windows are only hidden with CSS and stay mounted). |

Answer: **yes, workers are possible and useful, but only for CPU work**
(parsing, thumbnails, search, sorting). They cannot move React or the DOM, and
the host API is likely not reachable from them, so they do not fix render
storms or IPC fan-out alone.

## 4. Recommended architecture

Principle: the shell page does only DOM/React for chrome (menubar, dock, window
frames, launcher). Everything heavy sits behind an async, batched, cancellable
data layer and, for heavy UIs, in its own renderer.

```
 Shell renderer (main thread): chrome only, transitions, virtualised lists
   |  postMessage (transferables)
   +-- Data worker(s): parse/sort/filter/thumbnail-bytes/search   [new]
   |  async IPC (batched)
   +-- Domicile host / optional helper daemon: list+stat in one call,
   |     thumbnails, /proc sampling, indexing                      [later]
   +-- Module renderers (own webview): Folders, Texts, Terminal,
         Monitor, Browser... one process each                      [exists]
```

Rules to adopt:

1. No unbounded work in one task: budget 50 ms, yield with
   `scheduler.yield()` / `setTimeout` chunks.
2. Updates from the system (watch, dconf, windows) are coalesced
   (rAF or 100-250 ms) and applied in `startTransition`.
3. Lists are virtualised and paged everywhere (already so for the App Store).
4. One IPC call per user-visible operation: batch `stat`s, never
   one-IPC-per-item.
5. Anything that parses bytes goes to a worker.
6. Every heavy app is a module by default once its drag/drop works.

## 5. Prioritised incremental plan

**Step 0: measure first (0.5 day, no behaviour change).**
Extend the existing `startup-profile.ts` PerformanceObserver to run for the
whole session: `longtask` + `long-animation-frame` (LoAF, gives the script
that blocked) entries into the Console > Infos > Performance panel and the
devlog; add `performance.mark/measure` around `vfs.list`, thumbnail work and
big renders. Reproduce a freeze on the VM and read the culprit instead of
guessing. Everything below is ordered by expected value, confirm with this.

**Quick wins (1-3 days total, low risk)**
- Q1. Wrap non-urgent updates in `startTransition` / `useDeferredValue`
  (folder listing results, search filters, overview, launcher results).
- Q2. Coalesce watch events per folder (trailing 100-250 ms) and compare the
  new listing with the old before notifying (structural sharing: keep the same
  object when nothing changed so memoised rows do not re-render).
- Q3. Cap `vfs.list` symlink `stat` concurrency (e.g. 16) and stat lazily.
- Q4. Thumbnails: limit in-flight data-URL work (1 per frame via
  `scheduler.yield`), cache decoded results, prefer `blob:` URL / file URL
  over base64 (check CSP `img-src`).
- Q5. `content-visibility: auto` / unmount hidden windows' heavy subtrees
  (Folders tree, Settings panes) instead of just hiding them.
- Q6. Replace the 6 s fallback polling by a larger cap or by mtime checks.

**Medium (1-2 weeks)**
- M1. A data worker (`src/core/workers/`, same-origin file, verified under the
  CSP and `domicile://`): PNG chunk parsing, sorting/grouping/searching big
  listings, `.desktop` and ini parsing. Proof of concept on the thumbnailer;
  first spike must answer "does a Worker load and can it use the host API?".
- M2. Run Folders as a separate module by default on Linux once the drag-out
  tests pass (the migration is already built: `FilesHost`). This takes the
  worst offender out of the shell thread.
- M3. A batched host call for listings: one `list+stat` command (shell
  command via `processes.run` or a tiny helper) instead of N IPCs.
- M4. A render budget test: a unit/e2e check that fails when
  `__PILOTI_RENDER_COUNTS__` for MenuBar/Dock exceed N during a scripted
  scenario (open Folders with 5000 files).

**Long term (only if the measures still demand it)**
- L1. Helper daemon (listing, thumbnails, indexing, /proc), exposed over a
  Unix socket/D-Bus with push events; renderers become thin.
- L2. Move other heavy apps (Settings, Texts, Browser) to modules by default.
- L3. Ask Domicile upstream (report in `_docs/domicile-*.md`) for: the host
  API inside workers, `worker-src` for the shell CSP, and per-window
  renderer CPU stats to find who froze.

## 6. Open questions to answer with the VM (when the user allows a session)

1. Does `new Worker(new URL(...))` load under `domicile://` and the CSP?
2. Is `piloti` / `files` reachable inside a worker? (Expected: no.)
3. Which Chromium version does Domicile ship (LoAF, `scheduler.yield`)?
4. What do the long tasks look like during a real freeze (step 0)?

## 7. Out of scope

No application code changed. No VM test run.
