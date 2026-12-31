#!/usr/bin/env node
// Release: `npm run release -- <X.Y.Z|patch|minor|major> [options]`. See scripts/README.md.
// Bumps the version files, builds the .deb, commits, tags, pushes and creates the
// GitHub release. The push and the release then start the workflows (website and
// demo from main, Debian images from the published release).
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

const HELP = `Usage: npm run release -- <X.Y.Z|patch|minor|major> [options]

Run on main, clean and up to date with origin. Bumps package.json, package-lock.json,
packaging/debian/changelog and CHANGELOG.md, builds the .deb, commits "Release vX.Y.Z", tags,
pushes main and the tag, and runs "gh release create" with the .deb.

GitHub then builds, with nothing more to do here:
  - the website and the web demo (Build, Test & Deploy Website Demo, from the push to main);
  - the Debian images, attached to the release: trixie first, then sid (testing) (Build image, from the release).

Options:
  --dry-run        check and print the notes, write nothing
  --notes FILE     add the text of FILE as a summary to the notes
  --no-build       skip the .deb (the release then has no .deb: the image workflow fails)
  --no-push        stop after the local commit and tag
  --watch          after the release, follow the workflow runs until they end
  -h, --help       this help`;

const args = process.argv.slice(2);
if (args.length === 0 || args.includes("-h") || args.includes("--help")) {
  console.log(HELP);
  process.exit(0);
}
const flag = (n) => args.includes(n);
const dryRun = flag("--dry-run");
const noBuild = flag("--no-build");
const noPush = flag("--no-push");
const watch = flag("--watch");
const notesIdx = args.indexOf("--notes");
const notesFile = notesIdx >= 0 ? args[notesIdx + 1] : null;
const bump = args.find((a, i) => !a.startsWith("-") && (notesIdx < 0 || i !== notesIdx + 1));
if (!bump || (notesIdx >= 0 && !notesFile)) {
  console.error(HELP);
  process.exit(1);
}

const die = (m) => {
  console.error(`release: ${m}`);
  process.exit(1);
};
// A failed check stops a release; a dry run only reports it.
const check = (m) => (dryRun ? console.warn(`release (dry run): ${m}`) : die(m));
const run = (cmd, a, opts = {}) =>
  execFileSync(cmd, a, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], ...opts }).trim();
const show = (cmd, a) => {
  console.log(`$ ${cmd} ${a.join(" ")}`);
  const r = spawnSync(cmd, a, { cwd: ROOT, stdio: "inherit" });
  if (r.status !== 0) die(`${cmd} ${a[0]} failed`);
};
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const write = (f, s) => fs.writeFileSync(path.join(ROOT, f), s);

// --- Version ---------------------------------------------------------------
const current = JSON.parse(read("package.json")).version;
const [maj, min, pat] = current.split(".").map(Number);
let version = bump;
if (bump === "patch") version = `${maj}.${min}.${pat + 1}`;
else if (bump === "minor") version = `${maj}.${min + 1}.0`;
else if (bump === "major") version = `${maj + 1}.0.0`;
if (!/^\d+\.\d+\.\d+$/.test(version)) die(`"${bump}" is not X.Y.Z, patch, minor or major`);
const tag = `v${version}`;

// --- Checks ----------------------------------------------------------------
const branch = run("git", ["rev-parse", "--abbrev-ref", "HEAD"]);
if (branch !== "main") check(`on branch ${branch}, not main`);
const dirty = run("git", ["status", "--porcelain"]);
if (dirty) check(`the working tree is not clean (commit, stash or remove these first):\n${dirty}`);
run("git", ["fetch", "origin", "main", "--tags", "--quiet"]);
if (run("git", ["rev-parse", "HEAD"]) !== run("git", ["rev-parse", "origin/main"])) {
  check("main is not the same as origin/main (pull or push first)");
}
if (run("git", ["tag", "--list", tag])) check(`tag ${tag} already exists`);
if (!noPush && !dryRun) {
  const r = spawnSync("gh", ["auth", "status"], { stdio: "ignore" });
  if (r.status !== 0) die("gh is missing or not logged in (gh auth login)");
}

// --- Notes -----------------------------------------------------------------
let lastTag = "";
try {
  lastTag = run("git", ["describe", "--tags", "--abbrev=0", "--match", "v*"]);
} catch {
  /* first release */
}
const range = lastTag ? `${lastTag}..HEAD` : "HEAD";
// A commit and the revert that undoes it (both in this range) say nothing to the reader: drop the pair.
const logLines = run("git", ["log", "--no-merges", "--format=%h %s", range]).split("\n").filter(Boolean);
const reverted = new Set(logLines.map((l) => /^\S+ Revert "(.*)"$/.exec(l)?.[1]).filter(Boolean));
const commits = logLines
  .filter((l) => {
    const subject = l.slice(l.indexOf(" ") + 1);
    return !reverted.has(subject) && !(/^Revert "(.*)"$/.exec(subject) && reverted.has(/^Revert "(.*)"$/.exec(subject)[1]));
  })
  .map((l) => `- \`${l.slice(0, l.indexOf(" "))}\` ${l.slice(l.indexOf(" ") + 1)}`)
  .join("\n");
const summary = notesFile ? fs.readFileSync(path.resolve(notesFile), "utf8").trim() : "";
const intro = lastTag ? `Changes since ${lastTag}.` : "First release.";
// One source: the "Install on ..." subsections of the README, up to the APT repository one.
const readme = fs.readFileSync(path.join(ROOT, "README.md"), "utf8");
const installAt = readme.indexOf("### Install on ");
if (installAt < 0) die('README.md has no "### Install on ..." section');
// Relative links point into the repository: make them absolute, a release page has no such folder.
const install = readme
  .slice(installAt)
  .split(/\n### (?!Install on )|\n## /)[0]
  .trim()
  .replace(/\]\((?!https?:|#|mailto:)\.?\/?([^)\s]+)\)/g, "](https://github.com/yanbab/piloti-desktop/blob/main/$1)");
const notes = [intro, summary, commits, install].filter(Boolean).join("\n\n");

const now = new Date();
const iso = now.toISOString().slice(0, 10);
const D = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const M = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const p2 = (n) => String(n).padStart(2, "0");
const rfc2822 = `${D[now.getUTCDay()]}, ${p2(now.getUTCDate())} ${M[now.getUTCMonth()]} ${now.getUTCFullYear()} ${p2(now.getUTCHours())}:${p2(now.getUTCMinutes())}:00 +0000`;

console.log(`Release ${tag} (from ${current}${lastTag ? `, last tag ${lastTag}` : ""})\n`);
console.log(notes, "\n");
if (dryRun) {
  console.log("Dry run: nothing written.");
  process.exit(0);
}

// --- Bump ------------------------------------------------------------------
write("package.json", read("package.json").replace(/("version":\s*")[^"]+(")/, `$1${version}$2`));
if (fs.existsSync(path.join(ROOT, "package-lock.json"))) {
  const lock = JSON.parse(read("package-lock.json"));
  lock.version = version;
  if (lock.packages?.[""]) lock.packages[""].version = version;
  write("package-lock.json", `${JSON.stringify(lock, null, 2)}\n`);
}
const debEntry = `piloti-desktop (${version}-1) unstable; urgency=medium

  * Release ${tag}.

 -- yanbab <yanbab@gmail.com>  ${rfc2822}

`;
write("packaging/debian/changelog", debEntry + read("packaging/debian/changelog"));
const changelog = read("CHANGELOG.md");
const at = changelog.search(/^## /m);
const entry = `## ${version} — ${iso}\n\n${notes}\n\n`;
write("CHANGELOG.md", at < 0 ? `${changelog.trimEnd()}\n\n${entry}` : changelog.slice(0, at) + entry + changelog.slice(at));

// --- Build, commit, tag ----------------------------------------------------
const deb = path.join("dist", `piloti-desktop_${version}-1_all.deb`);
// MoreWaita and the Adwaita-colors themes are not in the image: they live in the APT repository,
// which is built from the assets of the releases. Only the ones that built are attached.
const iconDebs = [];
if (!noBuild) {
  // The icon-theme cache lives in dist/: a leftover one made the shell build fail (ENOTEMPTY) twice.
  fs.rmSync(path.join(ROOT, "dist", "icon-cache"), { recursive: true, force: true });
  show("npm", ["run", "build:deb"]);
  if (!fs.existsSync(path.join(ROOT, deb))) die(`${deb} was not built`);
  // One at a time, and a failure is only a warning: the Adwaita-colors ones need Debian (bash 4,
  // /usr/share/icons/Adwaita), so they do not build on a Mac. The APT repo keeps the last published ones.
  for (const name of ["morewaita-icon-theme", "adwaita-colors-icon-theme", "morewaita-colors-icon-theme"]) {
    const r = spawnSync("node", ["scripts/build-icon-debs.mjs", "--only", name], { cwd: ROOT, stdio: "inherit" });
    if (r.status !== 0) console.warn(`warning: ${name} was not built; it stays at its last published version in the APT repo`);
  }
  for (const f of fs.readdirSync(path.join(ROOT, "dist"))) {
    if (/^(morewaita|adwaita-colors|morewaita-colors)-icon-theme_.*_all\.deb$/.test(f)) iconDebs.push(path.join("dist", f));
  }
}
show("git", ["add", "package.json", "package-lock.json", "packaging/debian/changelog", "CHANGELOG.md"]);
show("git", ["commit", "-m", `Release ${tag}`]);
show("git", ["tag", "-a", tag, "-m", `Release ${tag}`]);
if (noPush) {
  console.log(`\nStopped before the push: ${tag} is committed and tagged locally.`);
  process.exit(0);
}

// --- Push and GitHub release -------------------------------------------------
show("git", ["push", "origin", "main", tag]);
const notesPath = path.join(ROOT, "dist", `release-notes-${version}.md`);
fs.mkdirSync(path.dirname(notesPath), { recursive: true });
fs.writeFileSync(notesPath, `${notes}\n`);
show("gh", ["release", "create", tag, ...(noBuild ? [] : [deb, ...iconDebs]), "--title", tag, "--notes-file", notesPath]);

// --- Workflows ---------------------------------------------------------------
console.log(`
Released ${tag}. GitHub now builds, without your machine:
  - website and demo: Build, Test & Deploy Website Demo (push to main)
  - Debian images (trixie, then sid), attached to the release as each is done: Build image (release)
Follow them: gh run list --limit 5   or   gh run watch`);
if (watch) {
  await new Promise((r) => setTimeout(r, 15000)); // let the runs appear
  const ids = JSON.parse(run("gh", ["run", "list", "--limit", "5", "--json", "databaseId,headSha,event,status"]))
    .filter((r) => r.status !== "completed" && ["push", "release"].includes(r.event))
    .map((r) => r.databaseId);
  for (const id of ids) spawnSync("gh", ["run", "watch", String(id), "--exit-status"], { cwd: ROOT, stdio: "inherit" });
}
