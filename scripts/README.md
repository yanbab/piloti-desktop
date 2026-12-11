# Scripts

Run from the project folder. `sh scripts/<name>.sh` works without the executable bit.
Every script prints its help when run with no argument (or `-h`); the ones that change
something need an explicit argument (`try.sh .`, `vm-build.sh run`, `npm run release -- 0.11.6`).

## Release (maintainer's machine)

```sh
npm run release                          # help
npm run release -- 0.11.6 --dry-run      # checks and notes preview, nothing written
npm run release -- 0.11.6                # or patch | minor | major
npm run release -- patch --notes summary.md   # add a summary paragraph to the notes
```

On `main`, clean and up to date with origin: bumps `package.json`, `package-lock.json`,
`packaging/debian/changelog` and `CHANGELOG.md` (commits since the last tag), builds the `.deb`,
commits `Release vX.Y.Z`, tags, pushes `main` and the tag, and runs `gh release create`
with the `.deb`. `--no-build` skips the `.deb`, `--no-push` stops after the local tag,
`--watch` follows the workflow runs below until they end.
Needs `gh` logged in. Cloud sessions cannot push tags or create releases: run it on the Mac.

The image and the site are built by GitHub, not by this script, so it works the same
without your machine afterwards:

- the push of `main` starts *Build, Test & Deploy Website Demo*: Jekyll site, web demo,
  and the signed APT repository (`/apt`, when `APT_GPG_PRIVATE_KEY` is configured),
  deployed to Pages (Pages only deploys from `main`, which is why the release commit
  goes there);
- the published release starts *Build image*: builds the `trixie` ISO and attaches it
  with `SHA256SUMS-trixie`, then does the same for `sid` (testing build: its failure
  does not fail the run). About 15 to 20 min each; an ISO over 2 GB is cut in
  `.iso.part-NN`.

`gh run list --limit 5` shows them; a failed image build is re-run by hand from
*Actions ▸ Build image ▸ Run workflow* (release `vX.Y.Z`, `attach_to_release`).

## Try a branch (Mac)

`try.sh` tries a branch from GitHub, or this folder as it is, in the web demo,
on the Linux VM, or both. This checkout never changes branch.

```sh
sh scripts/try.sh --list                 # recent branches on GitHub
sh scripts/try.sh <branch>               # web demo of the branch
sh scripts/try.sh <branch> website       # the Jekyll website (docs/) of the branch, http://localhost:4000
sh scripts/try.sh <branch> vm            # VM: build shell + app modules, reload the session
sh scripts/try.sh <branch> shell         # VM: shell only (fast)
sh scripts/try.sh <branch> deb           # VM: build and install the .deb (full)
sh scripts/try.sh <branch> all           # vm, then web
sh scripts/try.sh . [mode]               # this folder as it is (uncommitted too), default: VM then web demo
sh scripts/try.sh --all                  # main + every GitHub branch with work not yet in main, merged, on the VM and web
sh scripts/try.sh --all full             # same, with the .deb on the VM instead of vm
sh scripts/try.sh --clean                # remove the web worktrees
```

- **web**: the branch is checked out in `.claude/worktrees/try-<branch>`.
  `node_modules` is cloned from this folder when the lock file is the same,
  otherwise `npm ci` runs. Vite starts on the first free port from 5174 and opens
  the browser. Ctrl+C stops it.
- **website**: same worktree (no `node_modules`), then `bundle install` (gems in
  `docs/vendor/bundle`) and `jekyll serve` with live reload on the first free port
  from 4000. Needs Ruby 3+ and Bundler on the Mac; says so if missing.
- **vm** and **deb**: over ssh. The VM keeps its own clone with Linux
  `node_modules` (made on first use); `vm-try.sh` is copied there and run.
  `vm` rebuilds the shell and the app modules and reloads the session; the
  modules are copied to `/usr/share/piloti-desktop/apps` with `sudo` (a terminal,
  or sudo without password). Without sudo (Remote Control) the shell is still
  reloaded and the script prints the one `ssh -t … sudo cp` line to finish.
  `shell` skips the modules. Use `deb` only when `.desktop` files, icons or
  system files changed; then log out and back in.
- **Work in progress**: `sh scripts/try.sh .` copies this folder as
  it is, uncommitted changes included, to the VM, then opens the same folder in
  the web demo. If the VM is unreachable the web demo starts anyway.

The settings (ssh target, the VM's folder, the git repository, the worktree
folder, and the build folder used inside the VM) are in `scripts/try.conf`. To change them for yourself, put the lines in
`scripts/try.local.conf` (ignored by git); an environment variable of the same
name (`PILOTI_VM`, `PILOTI_VM_DIR`, `PILOTI_REPO`, `PILOTI_TREES`, `PILOTI_BUILD`) wins over both.
The VM's folder is on its disk, not a link or `/mnt/hgfs` (refused).

An ssh key saves typing the password each time:
`ssh-copy-id debian@192.168.162.236`. `deb` still asks for the sudo password.

**`deb` needs a real terminal for sudo.** Run from something without one (a
Remote Control session of a cloud thread), the build succeeds but the install
stops with `sudo: a terminal is required to read the password`. The `.deb` is
then in `~/.cache/piloti-try/dist/`: install it from a Mac terminal with

```sh
ssh -t debian@192.168.162.236 'sudo apt-get install -y --reinstall ~/.cache/piloti-try/dist/piloti-desktop_*.deb'
```

then log out and back in (session variables such as `QT_QPA_PLATFORMTHEME` are
read at login). The VM disk is nearly full: `--clean` only removes the Mac's
web worktrees, not the VM's.

## Inside the VM

These run in the VM, from a folder shared with the Mac or from its own clone.

| Script | What it does |
|---|---|
| `vm-try.sh dev\|deb <branch>` | Called by `try.sh`: fetch the branch into the VM's clone, then build (`dev`: shell and reload; `deb`: `.deb` and install). `--local <N>` builds the files `try.sh` copied over instead. |
| `vm-build.sh run` | Build the `.deb` from the shared folder: copies the sources to `~/.cache/piloti-deb-build` (the shared `node_modules` are macOS ones), builds, copies the `.deb` back to `dist/`. |
| `vm-samba.sh run` | Sets up two Samba shares for trying `network://`: `[public]` (guest) and `[private]` (user `piloti`, password `piloti`). Safe to run again. |

## Sample files (Mac)

`scripts/make-samples.sh <folder>` makes about 370 small files to try icons,
thumbnails, "Open with", packages, media and odd names in Folders: documents,
code, images, audio, archives, a harmless `.deb`, Flatpak refs, names with
spaces, accents, emoji and a very long one, hidden files, broken and good links,
a read-only file, a 100 MB file and a folder of 300 files. Copy it over:
`COPYFILE_DISABLE=1 tar cf - Samples | ssh yanbab@<vm> tar xf - -C ~`.

Not made here: video, mp3, ogg, webp, avif. Take them from Wikimedia Commons
(every media type, free licences), the Blender open movies (Big Buck Bunny, in
mp4, ogv and webm), Pixabay (free mp3 and ogg), the Internet Archive, a
`.deb` from deb.debian.org, a `.flatpakref` from flathub.org, and books in epub
from Project Gutenberg. For a video, Piloti's own screen recording makes one.

## Build and generate

| Script | Run | What it does |
|---|---|---|
| `build-apt-repo.sh` | `bash scripts/build-apt-repo.sh _site/apt` | Builds the signed static APT repository from release `.deb` assets for GitHub Pages. |
| `build-deb.mjs` | `npm run build:deb` | `.deb` from `rootfs/`, `dist/shell.js` and `packaging/debian/`. Flags: `--skip-build`, `--stage-only`, `--stage-dir <dir>`, `--out <file.deb>`. Works on macOS and Linux. |
| `build-icon-debs.mjs` | `npm run build:icon-debs` | Icon-theme `.deb`s into `dist/`: `piloti-icon-theme` (from `rootfs/`), `morewaita-icon-theme`, `adwaita-colors-icon-theme`, `morewaita-colors-icon-theme` (MoreWaita-&lt;colour&gt;, made by Adwaita-colors' `morewaita.sh`). Upstream tags are fetched at build time into `dist/icon-cache/` (all GPL-3.0; licence and AUTHORS go to `/usr/share/doc/<pkg>/`). Flags: `--only a,b`, `--out <dir>`. The two Adwaita-colors packages need bash ≥ 4 and Debian's `adwaita-icon-theme`: run them on Linux or in Docker (`docker run --rm -v "$PWD":/w -w /w debian:trixie` after `apt-get install nodejs curl ca-certificates adwaita-icon-theme adwaita-icon-theme-legacy dpkg-dev libgtk-3-bin`). Each package refreshes the icon cache in postinst/postrm. `piloti-desktop.deb` still ships Piloti itself; `piloti-icon-theme` `Replaces` it. |
| `generate-gschemas.ts` | `npm run generate:gschemas` | GSettings schema from the settings table. Run after changing `core/config/piloti-settings-ini.ts` (a test checks). |
| `generate-piloti-icons.mjs` | `npm run generate:icons` | Icons and default tree, after changing `rootfs/`. |
| `data-files.mjs` | (imported) | Lists `rootfs/` for the web demo (`__fs/`). Used by `vite.config.ts`. |
| `release.mjs` | `npm run release` | See Release above. |
| `version.mjs` | (imported) | Build version: `package.json`'s, then `-N` for the commits since the tag. `PILOTI_REVISION` overrides N. |

`--all` fetches GitHub, merges every branch that has commits not in `main` into
a scratch worktree (`.claude/worktrees/try-all`, from `origin/main`), and runs
`vm` then `web` on it. Nothing is pushed and `main` and your folder are not
touched. A branch that conflicts with the others is skipped and listed
(`SKIPPED`). Only pushed work counts: uncommitted changes are not in it.
Add a mode to pick one target (`--all vm`, `--all web`).
