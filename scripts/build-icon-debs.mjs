#!/usr/bin/env node
/**
 * Builds the icon-theme packages (all `Architecture: all`) into `dist/`:
 *
 *   piloti-icon-theme            Piloti       from rootfs/usr/share/icons/Piloti
 *   morewaita-icon-theme         MoreWaita    somepaulo/MoreWaita (GPL-3.0), fetched
 *   adwaita-colors-icon-theme    Adwaita-<c>  dpejoh/Adwaita-Colors (GPL-3.0), fetched
 *   morewaita-colors-icon-theme  MoreWaita-<c> made by Adwaita-Colors' morewaita.sh
 *
 * Upstream sources are fetched at build time (pinned tags, cached in
 * dist/icon-cache/); nothing third-party is committed. Their LICENSE/AUTHORS go to
 * /usr/share/doc/<package>/. Adwaita-colors needs bash >= 4 and Debian's
 * adwaita-icon-theme (it recolours it): run on Linux, or in Docker (see README).
 *
 * Usage: node scripts/build-icon-debs.mjs [--only <package>[,<package>]] [--out <dir>]
 */
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildVersion } from "./version.mjs";
import { REPO_ROOT, buildDebFromStage } from "./build-deb.mjs";

export const MOREWAITA_REF = "v50.1";
export const ADWAITA_COLORS_REF = "v2.6";
const MAINTAINER = "Piloti Desktop Maintainers <maintainers@piloti-desktop.org>";
const HOME_PAGE = "https://github.com/yanbab/piloti-desktop";

const walk = (dir, prefix = "") =>
  fs.existsSync(dir)
    ? fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
        const rel = prefix ? `${prefix}/${e.name}` : e.name;
        return e.isDirectory() ? walk(path.join(dir, e.name), rel) : [rel];
      })
    : [];

function fetchTarball(repo, ref, cacheDir) {
  const dest = path.join(cacheDir, `${repo.replace("/", "_")}-${ref}`);
  if (fs.existsSync(path.join(dest, ".ok"))) return dest;
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(dest, { recursive: true });
  const url = `https://github.com/${repo}/archive/refs/tags/${ref}.tar.gz`;
  console.log(`fetching ${url}`);
  execFileSync("sh", ["-c", `curl -fsSL "$1" | tar -xz -C "$2" --strip-components=1`, "sh", url, dest], { stdio: "inherit" });
  fs.writeFileSync(path.join(dest, ".ok"), "");
  return dest;
}

/** Copies `src` into `dst` keeping symlinks (icon themes use many), skipping `skip` names. */
function copyTree(src, dst, skip = []) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    if (skip.includes(e.name)) continue;
    const s = path.join(src, e.name);
    const d = path.join(dst, e.name);
    if (e.isSymbolicLink()) fs.symlinkSync(fs.readlinkSync(s), d);
    else if (e.isDirectory()) copyTree(s, d);
    else fs.copyFileSync(s, d);
  }
}

function addDoc(stage, pkg, files, extra = {}) {
  const dir = path.join(stage, "usr/share/doc", pkg);
  fs.mkdirSync(dir, { recursive: true });
  for (const [name, src] of Object.entries(files)) if (fs.existsSync(src)) fs.copyFileSync(src, path.join(dir, name));
  for (const [name, text] of Object.entries(extra)) fs.writeFileSync(path.join(dir, name), text);
}

const maint = (name) => `#!/bin/sh
set -e
# Refresh the GTK icon cache of every theme this package installs.
if [ "$1" = "configure" ] || [ "$1" = "triggered" ]${name === "postrm" ? ' || [ "$1" = "remove" ] || [ "$1" = "purge" ]' : ""}; then
  if command -v gtk-update-icon-cache >/dev/null 2>&1; then
    for d in @THEMES@; do
      [ -f "/usr/share/icons/$d/index.theme" ] && gtk-update-icon-cache -q -t -f "/usr/share/icons/$d" 2>/dev/null || true
    done
  fi
fi
exit 0
`;

/** Real theme directories under usr/share/icons of a staged package. */
const themeDirs = (stage) => fs.readdirSync(path.join(stage, "usr/share/icons"));

function writeControl(stage, p) {
  const files = walk(stage).filter((f) => !f.startsWith("DEBIAN/"));
  const size = files.reduce((n, f) => n + fs.lstatSync(path.join(stage, f)).size, 0);
  const deb = path.join(stage, "DEBIAN");
  fs.mkdirSync(deb, { recursive: true });
  const lines = [
    `Package: ${p.name}`, `Version: ${p.version}`, "Section: x11", "Priority: optional", "Architecture: all",
    `Installed-Size: ${Math.max(1, Math.ceil(size / 1024))}`,
    ...["Depends", "Recommends", "Suggests", "Replaces", "Breaks", "Provides"].filter((k) => p[k]).map((k) => `${k}: ${p[k]}`),
    `Maintainer: ${MAINTAINER}`, `Homepage: ${p.homepage}`,
    `Description: ${p.summary}`, ...p.details.map((l) => (l ? ` ${l}` : " .")), "",
  ];
  fs.writeFileSync(path.join(deb, "control"), lines.join("\n"));
  for (const s of ["postinst", "postrm"]) {
    const f = path.join(deb, s);
    fs.writeFileSync(f, maint(s).replace("@THEMES@", themeDirs(stage).join(" ")), { mode: 0o755 });
    fs.chmodSync(f, 0o755);
  }
}

function indexTheme({ name, comment, inherits, dirs, hidden }) {
  const secs = dirs.map((d) => `\n[${d.path}]\nContext=${d.context}\nSize=${d.size ?? 128}\nMinSize=${d.min ?? 8}\nMaxSize=${d.max ?? 512}\nType=${d.type ?? "Scalable"}\n`).join("");
  return `[Icon Theme]\nName=${name}\nComment=${comment}\nInherits=${inherits}\n${hidden ? "Hidden=true\n" : ""}Directories=${dirs.map((d) => d.path).join(",")}\n${secs}`;
}

const ctx = { places: "Places", status: "Status", actions: "Actions", apps: "Applications", mimetypes: "MimeTypes", categories: "Categories", emblems: "Emblems", emotes: "Emotes", legacy: "Legacy", ui: "UI", devices: "Devices", mimes: "MimeTypes" };

function bashOk() {
  const r = spawnSync("bash", ["-c", "echo ${BASH_VERSINFO[0]}"], { encoding: "utf8" });
  return Number(r.stdout) >= 4;
}

/** Runs upstream Adwaita-colors `setup` into `outDir` (Adwaita-<variant> dirs). */
function runAdwaitaColors(src, outDir) {
  if (!bashOk() || !fs.existsSync("/usr/share/icons/Adwaita/scalable")) {
    throw new Error("Adwaita-colors needs bash >= 4 and /usr/share/icons/Adwaita (adwaita-icon-theme): run on Debian or in Docker (scripts/README.md).");
  }
  fs.mkdirSync(outDir, { recursive: true });
  execFileSync("bash", ["./setup", "-i", "-f", "-p", outDir], { cwd: src, stdio: "inherit" });
}

const BUILDERS = {
  "piloti-icon-theme"({ stage, version }) {
    copyTree(path.join(REPO_ROOT, "rootfs/usr/share/icons/Piloti"), path.join(stage, "usr/share/icons/Piloti"));
    addDoc(stage, "piloti-icon-theme", { copyright: path.join(REPO_ROOT, "packaging/debian/copyright") });
    return {
      Depends: "papirus-icon-theme, adwaita-icon-theme, hicolor-icon-theme",
      Replaces: `piloti-desktop (<= ${version})`,
      summary: "Piloti icon theme with animated Lottie icons",
      details: ["Icon theme of Piloti Desktop: animated folders, documents, trash and", "app icons that follow the desktop accent colour. It inherits Papirus,", "Adwaita and hicolor, so it works as a normal icon theme in any desktop."],
    };
  },
  "morewaita-icon-theme"({ stage, cache }) {
    const src = fetchTarball("somepaulo/MoreWaita", MOREWAITA_REF, cache);
    const dst = path.join(stage, "usr/share/icons/MoreWaita");
    copyTree(src, dst, ["_dev", "_extras", ".github", ".gitignore", "meson.build", "install.sh", "README.md", "PACKAGING.md", "CONTRIBUTING.md", "LICENSE", "AUTHORS"]);
    addDoc(stage, "morewaita-icon-theme", { copyright: path.join(src, "LICENSE"), AUTHORS: path.join(src, "AUTHORS"), "README.md": path.join(src, "README.md") });
    return {
      Depends: "adwaita-icon-theme, adwaita-icon-theme-legacy, hicolor-icon-theme",
      Recommends: "papirus-icon-theme",
      homepage: "https://github.com/somepaulo/MoreWaita",
      summary: "MoreWaita, an Adwaita-styled companion icon theme",
      details: ["MoreWaita adds Adwaita-styled icons for many popular apps and file types", "that GNOME's own icon theme lacks. It inherits Adwaita.", "", `Upstream ${MOREWAITA_REF}, GPL-3.0, packaged unmodified by Piloti Desktop.`],
      version: MOREWAITA_REF.slice(1) + "-1",
    };
  },
  "adwaita-colors-icon-theme"({ stage, cache }) {
    const src = fetchTarball("dpejoh/Adwaita-Colors", ADWAITA_COLORS_REF, cache);
    runAdwaitaColors(src, path.join(stage, "usr/share/icons"));
    addDoc(stage, "adwaita-colors-icon-theme", { copyright: path.join(src, "LICENSE"), "README.md": path.join(src, "README.md") });
    return {
      Depends: "adwaita-icon-theme, adwaita-icon-theme-legacy, hicolor-icon-theme",
      Suggests: "morewaita-icon-theme",
      homepage: "https://github.com/dpejoh/Adwaita-Colors",
      summary: "Adwaita icon theme in accent colours (Adwaita-blue, -teal, -pink...)",
      details: ["Accent-coloured variants of Adwaita's folders and place icons, generated", "from the installed adwaita-icon-theme at build time. Installs Adwaita-blue,", "-brown, -green, -orange, -pink, -purple, -red, -slate, -teal and -yellow.", "", `Upstream ${ADWAITA_COLORS_REF}, GPL-3.0.`],
      version: ADWAITA_COLORS_REF.slice(1) + "-1",
    };
  },
  "morewaita-colors-icon-theme"({ stage, cache }) {
    const src = fetchTarball("dpejoh/Adwaita-Colors", ADWAITA_COLORS_REF, cache);
    const mw = fetchTarball("somepaulo/MoreWaita", MOREWAITA_REF, cache);
    const work = fs.mkdtempSync(path.join(os.tmpdir(), "mwc-"));
    try {
      // Upstream morewaita.sh patches the Adwaita-<colour> dirs it finds under
      // $HOME/.local/share/icons next to MoreWaita; run it there, then ship only
      // the mimetype icons it added, as MoreWaita-<colour> (no file clash with
      // adwaita-colors-icon-theme).
      const icons = path.join(work, ".local/share/icons");
      runAdwaitaColors(src, icons);
      copyTree(mw, path.join(icons, "MoreWaita"));
      const before = new Map();
      for (const v of fs.readdirSync(icons).filter((d) => d.startsWith("Adwaita-"))) {
        for (const f of walk(path.join(icons, v, "scalable/mimetypes"))) before.set(`${v}/${f}`, fs.readFileSync(path.join(icons, v, "scalable/mimetypes", f)));
      }
      execFileSync("bash", [path.join(src, "morewaita.sh")], { env: { ...process.env, HOME: work }, stdio: "inherit", cwd: src });
      for (const v of fs.readdirSync(icons).filter((d) => d.startsWith("Adwaita-"))) {
        const colour = v.slice("Adwaita-".length);
        const out = path.join(stage, "usr/share/icons", `MoreWaita-${colour}`, "scalable/mimetypes");
        for (const f of walk(path.join(icons, v, "scalable/mimetypes"))) {
          const p = path.join(icons, v, "scalable/mimetypes", f);
          const old = before.get(`${v}/${f}`);
          if (fs.lstatSync(p).isSymbolicLink()) continue;
          if (old && old.equals(fs.readFileSync(p))) continue;
          fs.mkdirSync(path.dirname(path.join(out, f)), { recursive: true });
          fs.copyFileSync(p, path.join(out, f));
        }
        fs.writeFileSync(path.join(stage, "usr/share/icons", `MoreWaita-${colour}`, "index.theme"), indexTheme({
          name: `MoreWaita-${colour}`, comment: `MoreWaita file-type icons recoloured for Adwaita-${colour}`,
          inherits: `Adwaita-${colour},MoreWaita,Adwaita,AdwaitaLegacy,hicolor`, hidden: true,
          dirs: [{ path: "scalable/mimetypes", context: ctx.mimetypes }],
        }));
      }
    } finally {
      fs.rmSync(work, { recursive: true, force: true });
    }
    addDoc(stage, "morewaita-colors-icon-theme", { copyright: path.join(src, "LICENSE") });
    return {
      Depends: "adwaita-colors-icon-theme, morewaita-icon-theme",
      homepage: "https://github.com/dpejoh/Adwaita-Colors",
      summary: "MoreWaita file-type icons in the Adwaita-colors accents",
      details: ["MoreWaita-<colour> themes (blue, teal, pink...): MoreWaita's file-type", "icons recoloured by Adwaita-colors' morewaita.sh, on top of Adwaita-<colour>.", "", `Upstream Adwaita-colors ${ADWAITA_COLORS_REF} and MoreWaita ${MOREWAITA_REF}, GPL-3.0.`],
      version: ADWAITA_COLORS_REF.slice(1) + "-1",
    };
  },
};

export function buildIconDebs({ only, outDir = path.join(REPO_ROOT, "dist") } = {}) {
  const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "package.json"), "utf8"));
  const built = buildVersion();
  const version = built.startsWith(`${pkg.version}-`) ? built : `${pkg.version}-1`;
  const cache = path.join(REPO_ROOT, "dist", "icon-cache");
  fs.mkdirSync(cache, { recursive: true });
  const results = [];
  for (const name of Object.keys(BUILDERS)) {
    if (only && !only.includes(name)) continue;
    const stage = fs.mkdtempSync(path.join(os.tmpdir(), `${name}-`));
    try {
      const meta = BUILDERS[name]({ stage, version, cache });
      const p = { name, version, homepage: HOME_PAGE, ...meta };
      writeControl(stage, p);
      const deb = path.join(outDir, `${name}_${p.version}_all.deb`);
      buildDebFromStage(stage, deb);
      console.log(`Built ${deb}`);
      results.push(deb);
    } finally {
      fs.rmSync(stage, { recursive: true, force: true });
    }
  }
  return results;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2);
  const get = (f) => (a.includes(f) ? a[a.indexOf(f) + 1] : undefined);
  buildIconDebs({ only: get("--only")?.split(","), outDir: get("--out") ? path.resolve(get("--out")) : undefined });
}
