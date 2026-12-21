# Scripts

## Release 

```sh
npm run release                               # help
npm run release -- 0.11.6 --dry-run           # checks and notes preview, nothing written
npm run release -- 0.11.6                     # or patch | minor | major
npm run release -- patch --notes summary.md   # add a summary paragraph to the notes
```

## Test

`try.sh` tries a branch from GitHub, or this folder as it is, in the web demo,
on a VM, or both.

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
  from 4000. Needs Ruby 3+ and Bundler on the host; says so if missing.
- **vm** and **deb**: over ssh. The VM keeps its own clone with Linux
  `node_modules` (made on first use); `vm-try.sh` is copied there and run.
  `vm` rebuilds the shell and the app modules and reloads the session; the
  modules are copied to `/usr/share/piloti-desktop/apps` with `sudo` (a terminal,
  or sudo without password). Without sudo (Remote Control) the shell is still
  reloaded and the script prints the one `ssh -t … sudo cp` line to finish.
  `shell` skips the modules. Use `deb` when `.desktop` files, icons or
  system files changed; then log out and back in.
- **Work in progress**: 

  `sh scripts/try.sh .` copies this folder as
  it is, uncommitted changes included, to the VM, then opens the same folder in
  the web demo. If the VM is unreachable the web demo starts anyway.

#### Config

See `scripts/try.conf` / `scripts/try.local.conf` (ignored by git); an environment variable of the same
name (`PILOTI_VM`, `PILOTI_VM_DIR`, `PILOTI_REPO`, `PILOTI_TREES`, `PILOTI_BUILD`) wins over both.

#### Check the VM

```sh
node scripts/vm-check.mjs                # the desktop running on the VM, with a real pointer
node scripts/vm-check.mjs --web <url>    # the same checks on the demo, to work on the script
```

Before each release: the window menu, light and dark per app, About, the
screenshot picker, the control panel. It ends with the list of what is left to
do by hand. It stops if the VM was used less than a minute ago (`--force`), and
needs "Remote DevTools" (Console ▸ Tests), then a new login.

#### In a VM

These run in a VM, from a folder shared with the host or from its own clone.

| Script | What it does |
|---|---|
| `vm-try.sh dev\|deb <branch>` | Called by `try.sh`: fetch the branch into the VM's clone, then build (`dev`: shell and reload; `deb`: `.deb` and install). `--local <N>` builds the files `try.sh` copied over instead. |
| `vm-build.sh run` | Build the `.deb` from the shared folder: copies the sources to `~/.cache/piloti-deb-build` (the shared `node_modules` are host ones), builds, copies the `.deb` back to `dist/`. |
| `vm-setup.sh run [--key <pubkey>]` | First thing after installing the ISO in the VMware VM: apt packages (git, node, npm, rsync, ssh, open-vm-tools, Chromium libraries for Playwright…), ssh on, passwordless sudo, Samba shares, then prints the VM's IP and the lines to paste on the Mac (`ssh-copy-id`, `PILOTI_VM_DEFAULT`). `vm-setup.sh ip` prints only the IP. Safe to run again. |
| `vm-create.sh <iso> [name]` | **On the Mac.** Writes a VMware Fusion VM (blank disk, UEFI or `--bios`, 3D, NAT, ISO in the drive and first in the boot order) in `~/Virtual Machines.localized` and starts it. `--ip <name>` prints its IP. Then install, reboot and run `vm-setup.sh`. |
| `vm-samba.sh run` | Sets up two Samba shares for trying `network://`: `[public]` (guest) and `[private]` (user `piloti`, password `piloti`). Safe to run again. |

#### Test the ISO

`scripts/iso-test.sh <iso> [--mode bios|uefi|both]` installs an ISO from
`packaging/live-iso` to a virtual disk in QEMU, in BIOS and in UEFI mode: it boots the ISO, runs
`install-disk` over ssh, checks the new disk (first-boot marker, no live user, GRUB, EFI loader…),
then boots the disk alone and saves a screenshot of the first boot (`<out>/<mode>/first-boot.ppm`).
Needs `qemu-system-x86_64`, `sshpass`, `python3` and `ovmf`; KVM when there. The *Build image*
workflow runs it after the trixie build (it never fails the run; its log and screenshots are in the
`iso-test-trixie` artifact).

#### Test files

`scripts/make-samples.sh <folder>` makes about 370 small files to try icons,
thumbnails, "Open with", packages, media and odd names in Folders.

## Build

| Script | Run | What it does |
|---|---|---|
| `build-apt-repo.sh` | `bash scripts/build-apt-repo.sh _site/apt` | Builds the signed static APT repository from release `.deb` assets for GitHub Pages. |
| `build-deb.mjs` | `npm run build:deb` | `.deb` from `rootfs/`, `dist/shell.js` and `packaging/debian/`. Flags: `--skip-build`, `--stage-only`, `--stage-dir <dir>`, `--out <file.deb>`. Works on macOS and Linux. |
| `build-icon-debs.mjs` | `npm run build:icon-debs` | Icon-theme `.deb`s into `dist/`: `piloti-icon-theme` (from `rootfs/`), `morewaita-icon-theme`, `adwaita-colors-icon-theme`, `morewaita-colors-icon-theme` (MoreWaita-&lt;colour&gt;, made by Adwaita-colors' `morewaita.sh`). |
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
