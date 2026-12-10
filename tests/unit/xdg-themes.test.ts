import { describe, expect, it } from "bun:test";
import { listInstalledThemes } from "@/core/xdg/xdg-themes";

/** A folder tree: a name maps to a subtree, a string is a file's text. */
type Tree = { [name: string]: Tree | string };

function reader(root: Tree) {
  const at = (path: string): Tree | string | undefined => {
    let node: Tree | string | undefined = root;
    for (const part of path.split("/").filter(Boolean)) {
      node = typeof node === "object" ? node[part] : undefined;
    }
    return node;
  };
  const result = <T>(ok: T | undefined) => ({
    match: <U>(m: { Ok: (v: T) => U; Err: () => U }) => (ok === undefined ? m.Err() : m.Ok(ok)),
  });
  return {
    readDir: async (path: string) => {
      const node = at(path);
      return result(
        typeof node === "object"
          ? Object.entries(node).map(([name, child]) => ({ name, fileType: typeof child === "object" ? 1 : 0 }))
          : undefined,
      );
    },
    readText: async (path: string) => {
      const node = at(path);
      return result(typeof node === "string" ? node : undefined);
    },
  };
}

describe("installed themes", () => {
  it("sorts GTK themes, icon themes, cursors and Qt styles apart", async () => {
    const files = reader({
      usr: {
        share: {
          themes: { Orchis: { "gtk-3.0": { "gtk.css": "" } }, Emacs: { "gtk-3.0": { "gtk-keys.css": "" } } },
          icons: {
            Papirus: { "index.theme": "[Icon Theme]\nDirectories=48x48", "48x48": {} },
            "Yaru-dark": { "index.theme": "[Icon Theme]\nInherits=Yaru" },
            Bibata: { "index.theme": "[Icon Theme]", cursors: {} },
            Both: { "index.theme": "[Icon Theme]\nDirectories=scalable", cursors: {}, scalable: {} },
            "Adwaita-green": { "index.theme": "[Icon Theme]\nHidden=true\nInherits=Adwaita" },
            hicolor: { "index.theme": "[Icon Theme]\nDirectories=16x16", "16x16": {} },
            NoIndex: { "16x16": {} },
          },
        },
        lib: { "x86_64-linux-gnu": { qt6: { plugins: { styles: { "libkvantum.so": "", "libqt6ct-style.so": "", "adwaita.so": "" } } } } },
      },
    });
    expect(await listInstalledThemes(files)).toEqual({
      gtk: ["Orchis"],
      icons: ["Both", "Papirus", "Yaru-dark"],
      hiddenIcons: ["Adwaita-green"],
      cursors: ["Bibata", "Both"],
      qt: ["adwaita", "kvantum"],
    });
  });
});
