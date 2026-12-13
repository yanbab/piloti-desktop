/**
 * The GTK, icon, cursor and Qt styles installed here, found in the XDG theme
 * folders (`$HOME` ones first, relative like `XDG_ICON_BASE_DIRS`).
 */
import { XDG_ICON_BASE_DIRS, type XdgFileReader } from "./xdg-basedir";

export interface InstalledThemes {
  gtk: string[];
  icons: string[];
  /** Icon themes not to pick, such as the colors of Adwaita-colors: used as variants. */
  hiddenIcons: string[];
  cursors: string[];
  qt: string[];
}

const GTK_THEME_DIRS: readonly string[] = [
  ".themes",
  ".local/share/themes",
  "/usr/local/share/themes",
  "/usr/share/themes",
];

/** Not themes to pick: fallbacks and the system alias. */
const HIDDEN_ICON_THEMES = new Set(["default", "hicolor", "locolor"]);

const isDir = (entry: { fileType: number }) => entry.fileType === 1 || entry.fileType === 2;

async function subdirs(files: XdgFileReader, dir: string): Promise<{ name: string }[]> {
  const res = await files.readDir(dir);
  return res
    .match({ Ok: (entries) => entries, Err: () => [] })
    .filter((entry) => isDir(entry) && !entry.name.startsWith("."));
}

/** Qt style plugin names (`adwaita.so`, `libkvantum.so`…): file names without `lib` and `style`; not the qt5ct/qt6ct platform themes. */
function qtStyleName(file: string): string | null {
  const match = /^(?:lib)?(.+)\.so$/.exec(file);
  if (!match) return null;
  const name = match[1]!.replace(/-?style$/, "");
  return name && !/^qt[56]ct$/.test(name) ? name : null;
}

/** An icon theme lists directories or inherits another (Yaru-dark only inherits Yaru). */
const hasIcons = (index: string) => /^Directories=\S/m.test(index) || /^Inherits=\S/m.test(index);

export async function listInstalledThemes(files: XdgFileReader): Promise<InstalledThemes> {
  const gtk = new Set<string>();
  const icons = new Set<string>();
  const hiddenIcons = new Set<string>();
  const cursors = new Set<string>();
  const qt = new Set<string>();

  await Promise.all([
    ...GTK_THEME_DIRS.map(async (base) => {
      await Promise.all(
        (await subdirs(files, base)).map(async ({ name }) => {
          for (const dir of ["gtk-3.0", "gtk-4.0"]) {
            // Default and Emacs only hold gtk-keys.css (key bindings): a stylesheet makes a theme.
            const res = await files.readDir(`${base}/${name}/${dir}`);
            if (res.match({ Ok: (list) => list.some((e) => e.name === "gtk.css"), Err: () => false })) {
              gtk.add(name);
              return;
            }
          }
        }),
      );
    }),
    ...XDG_ICON_BASE_DIRS.map(async (base) => {
      await Promise.all(
        (await subdirs(files, base)).map(async ({ name }) => {
          const index = await files.readText(`${base}/${name}/index.theme`);
          const text = index.match({ Ok: (t) => t, Err: () => "" });
          if (!text.trim()) return;
          const inside = await subdirs(files, `${base}/${name}`);
          if (inside.some((d) => d.name === "cursors")) cursors.add(name);
          if (!HIDDEN_ICON_THEMES.has(name) && hasIcons(text)) {
            (/^Hidden=true/m.test(text) ? hiddenIcons : icons).add(name);
          }
        }),
      );
    }),
    (async () => {
      // Debian keeps plugins under /usr/lib/<multiarch>/qt{5,6}/plugins/styles.
      const libs = ["/usr/lib", ...(await subdirs(files, "/usr/lib")).map((d) => `/usr/lib/${d.name}`)];
      await Promise.all(
        libs.flatMap((lib) =>
          ["qt5", "qt6"].map(async (qtDir) => {
            const res = await files.readDir(`${lib}/${qtDir}/plugins/styles`);
            for (const entry of res.match({ Ok: (list) => list, Err: () => [] })) {
              const name = qtStyleName(entry.name);
              if (name) qt.add(name);
            }
          }),
        ),
      );
    })(),
  ]);

  const sorted = (set: Set<string>) => Array.from(set).sort((a, b) => a.localeCompare(b));
  return { gtk: sorted(gtk), icons: sorted(icons), hiddenIcons: sorted(hiddenIcons), cursors: sorted(cursors), qt: sorted(qt) };
}
