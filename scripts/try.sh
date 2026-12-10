#!/bin/sh
# Try a branch, from the Mac: in the web demo, on the Linux VM, or both.
#
#   scripts/try.sh --all [mode]       main + every GitHub branch with work not in main, merged
#                                     in a scratch worktree (conflicting ones skipped), then vm and web
#   scripts/try.sh . [mode]           this folder as it is (uncommitted too), default: vm, then web
#   scripts/try.sh <branch> [web|website|vm|shell|deb|all]
#
#     web    web demo of the branch in its own worktree, opened in the browser (default)
#     website the Jekyll site (docs/) of the branch, served on http://localhost:4000 (needs Ruby + bundler)
#     vm     VM builds the shell and the app modules, reloads the session
#     shell  as vm, without the modules (faster)
#     deb    VM builds the .deb and installs it (full, asks sudo)
#     all    vm, then web (default for ".")
#     full   deb, then web
#
#   <branch> is a branch on GitHub (claude/project-thread-xxxx, main...), or
#   "." for this folder as it is, uncommitted changes included.
#
#   scripts/try.sh --list     branches on GitHub, newest first
#   scripts/try.sh --clean    remove the web worktrees
#
# The VM is reached over ssh. Its address, its folder and the git repository
# are in scripts/try.conf (override in scripts/try.local.conf or with
# PILOTI_VM, PILOTI_VM_DIR, PILOTI_REPO, PILOTI_TREES). The VM keeps its own
# clone with Linux node_modules, made on first use. Not a shared folder.
set -eu

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
. "$ROOT/scripts/try.conf"
[ ! -f "$ROOT/scripts/try.local.conf" ] || . "$ROOT/scripts/try.local.conf"
VM="${PILOTI_VM:-$PILOTI_VM_DEFAULT}"
VM_DIR="${PILOTI_VM_DIR:-$PILOTI_VM_DIR_DEFAULT}"
REPO="${PILOTI_REPO:-$PILOTI_REPO_DEFAULT}"
TREES="$ROOT/${PILOTI_TREES:-$PILOTI_TREES_DEFAULT}"

die() { echo "try: $*" >&2; exit 1; }

case "${1:-}" in
  "" | -h | --help)
    sed -n '2,28p' "$0" | sed 's/^# \{0,1\}//'
    exit 0
    ;;
  --list)
    git -C "$ROOT" fetch --quiet --prune origin
    git -C "$ROOT" for-each-ref --sort=-committerdate --count=15 \
      --format='%(committerdate:relative)	%(refname:lstrip=3)	%(subject)' refs/remotes/origin |
      grep -v '	HEAD	' || true
    exit 0
    ;;
  --clean)
    for tree in "$TREES"/try-*; do
      [ -d "$tree" ] || continue
      git -C "$ROOT" worktree remove --force "$tree" && echo "removed $tree"
    done
    git -C "$ROOT" worktree prune
    exit 0
    ;;
esac

BRANCH="$1"
case "$BRANCH" in --all) BRANCH="+" ;; esac
if [ "$BRANCH" = "." ] || [ "$BRANCH" = "+" ]; then MODE="${2:-all}"; else MODE="${2:-web}"; fi
case "$MODE" in web | website | vm | shell | deb | all | full) ;; *) die "unknown mode '$MODE' (web, website, vm, shell, deb, all, full)" ;; esac

# --- web -----------------------------------------------------------------

free_port() {
  port=5174
  while lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null 2>&1; do port=$((port + 1)); done
  echo "$port"
}

# The branch in its own worktree, so this checkout is never switched.
web_tree() {
  if [ "$BRANCH" = "." ]; then
    echo "$ROOT"
    return
  fi
  if [ "$BRANCH" = "+" ]; then
    tree="$TREES/try-all"
    git -C "$ROOT" fetch --quiet --prune origin
    sha="$(git -C "$ROOT" rev-parse origin/main)"
    if [ -d "$tree" ]; then
      git -C "$tree" merge --abort >/dev/null 2>&1 || true
      git -C "$tree" checkout --quiet --force --detach "$sha"
    else
      mkdir -p "$TREES"
      git -C "$ROOT" worktree add --quiet --detach "$tree" "$sha"
    fi
    git -C "$tree" clean --quiet -fd
    for ref in $(git -C "$ROOT" for-each-ref --format='%(refname:lstrip=3)' refs/remotes/origin); do
      case "$ref" in HEAD | main) continue ;; esac
      [ "$(git -C "$ROOT" rev-list --count "origin/main..origin/$ref")" -gt 0 ] || continue
      if git -C "$tree" -c user.name=try -c user.email=try@localhost merge --quiet --no-edit "origin/$ref" >/dev/null 2>&1; then
        echo "merged   $ref" >&2
      else
        git -C "$tree" merge --abort >/dev/null 2>&1 || true
        echo "SKIPPED  $ref (conflicts with the others)" >&2
      fi
    done
  else
    slug="try-$(echo "$BRANCH" | tr '/' '-')"
  tree="$TREES/$slug"
  git -C "$ROOT" fetch --quiet origin "$BRANCH" || die "no branch '$BRANCH' on GitHub (scripts/try.sh --list)"
  sha="$(git -C "$ROOT" rev-parse FETCH_HEAD)"
  if [ -d "$tree" ]; then
    git -C "$tree" checkout --quiet --force --detach "$sha"
  else
    mkdir -p "$TREES"
    git -C "$ROOT" worktree add --quiet --detach "$tree" "$sha"
  fi
  fi
  # The website is Jekyll only: no node_modules.
  [ "$MODE" != website ] || { echo "$tree"; return; }
  # node_modules: an APFS clone of ours when the lock file is the same, else npm ci.
  if ! cmp -s "$tree/package-lock.json" "$tree/node_modules/.piloti-lock"; then
    rm -rf "$tree/node_modules"
    if cmp -s "$tree/package-lock.json" "$ROOT/package-lock.json" && [ -d "$ROOT/node_modules" ] &&
      cp -Rc "$ROOT/node_modules" "$tree/node_modules" 2>/dev/null; then
      echo "node_modules cloned from $ROOT" >&2
    else
      (cd "$tree" && npm ci --no-audit --no-fund >&2)
    fi
    # A clone of node_modules that does not match the lock file (installed on
    # another OS or an older version): start again with a clean install.
    if ! (cd "$tree" && npm ls --depth=0 >/dev/null 2>&1); then
      echo "node_modules does not match package-lock.json: npm ci" >&2
      rm -rf "$tree/node_modules"
      (cd "$tree" && npm ci --no-audit --no-fund >&2)
    fi
    cp "$tree/package-lock.json" "$tree/node_modules/.piloti-lock"
  fi
  echo "$tree"
}

run_web() {
  tree="${TREE:-$(web_tree)}"
  port="$(free_port)"
  echo "web: $(git -C "$tree" log -1 --format='%h %s') -> http://localhost:$port (Ctrl+C to stop)"
  cd "$tree"
  exec npx vite --config config/vite.config.ts --port "$port" --strictPort --open
}

run_website() {
  command -v ruby >/dev/null 2>&1 && command -v bundle >/dev/null 2>&1 ||
    die "website needs Ruby and Bundler (macOS: brew install ruby, then gem install bundler; Debian: sudo apt install ruby-full)"
  tree="${TREE:-$(web_tree)}"
  port=4000
  while lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null 2>&1; do port=$((port + 1)); done
  echo "website: $(git -C "$tree" log -1 --format='%h %s' 2>/dev/null) -> http://localhost:$port (Ctrl+C to stop)"
  cd "$tree/docs"
  # Gems go in docs/vendor/bundle (ignored by Jekyll), so no sudo and nothing global.
  export BUNDLE_PATH="$tree/docs/vendor/bundle"
  bundle check >/dev/null 2>&1 || bundle install --quiet ||
    die "bundle install failed (Ruby 3+ and network needed)"
  exec bundle exec jekyll serve --port "$port" --livereload --open-url
}

# --- VM ------------------------------------------------------------------

run_vm() {
  vm_mode="$1"
  if [ "$BRANCH" = "." ] || [ "$BRANCH" = "+" ]; then
    # A folder as it is (ours, or the merged one): copy it over, the VM builds that.
    src="${TREE:-$ROOT}"
    ssh "$VM" "mkdir -p '$VM_DIR'"
    rsync -az --no-perms --executability --delete \
      --exclude node_modules --exclude dist --exclude .git --exclude _docs \
      --exclude test-results --exclude docs/demo --exclude packaging/live-iso/build --exclude '/.*' \
      "$src"/ "$VM:$VM_DIR"/
    revision="$(git -C "$src" describe --tags --long 2>/dev/null | sed 's/^v[^-]*-\([0-9]*\)-.*/\1/')"
    ref="--local ${revision:-0}"
  else
    ref="$BRANCH"
  fi
  scp -q "$ROOT/scripts/vm-try.sh" "$VM:/tmp/piloti-vm-try.sh"
  # -t: sudo may ask for the password (deb).
  ssh -t "$VM" "PILOTI_DIR='$VM_DIR' PILOTI_REPO='$REPO' sh /tmp/piloti-vm-try.sh $vm_mode $ref"
}

# The merged tree is made once, for the VM and the web.
[ "$BRANCH" != "+" ] || { TREE="$(web_tree)"; echo "try: all branches in $TREE" >&2; }

case "$MODE" in
  web) run_web ;;
  website) run_website ;;
  vm) run_vm dev ;;
  shell) run_vm shell ;;
  deb) run_vm deb ;;
  full)
    run_vm deb || echo "try: VM step failed, starting the web demo anyway" >&2
    run_web
    ;;
  all)
    # The web demo starts even if the VM is unreachable.
    run_vm dev || echo "try: VM step failed, starting the web demo anyway" >&2
    run_web
    ;;
esac
