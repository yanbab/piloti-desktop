import { expect, test } from "bun:test";
import { buildSystemWallpapers, splitConcatenatedFiles } from "@/core/system/system-wallpapers";

const xml = `<wallpapers>
<wallpaper deleted="false"><name>Blobs</name><filename>/usr/share/backgrounds/gnome/blobs-l.svg</filename><filename-dark>/usr/share/backgrounds/gnome/blobs-d.svg</filename-dark><options>zoom</options></wallpaper>
<wallpaper><name>Gone</name><filename>/usr/share/backgrounds/gone.jpg</filename></wallpaper>
<wallpaper><name>Slides</name><filename>/usr/share/backgrounds/gnome/adwaita-timed.xml</filename></wallpaper>
</wallpapers>`;

test("splits concatenated files", () => {
  const out = splitConcatenatedFiles("@@/a.xml\none\n\n@@/b.xml\ntwo\n");
  expect(out.map((f) => f.path)).toEqual(["/a.xml", "/b.xml"]);
});

test("builds XML entries with dark variants, skips missing files, lists loose images", () => {
  const existing = new Set([
    "/usr/share/backgrounds/gnome/blobs-l.svg",
    "/usr/share/backgrounds/gnome/blobs-d.svg",
    "/usr/share/backgrounds/gnome/adwaita-timed.xml",
    "/usr/share/desktop-base/futureprototype-theme/wallpaper/contents/images/1920x1080.svg",
  ]);
  const list = buildSystemWallpapers([{ path: "/x.xml", text: xml }], existing, [
    "/usr/share/backgrounds/gnome/blobs-l.svg",
    "/usr/share/desktop-base/futureprototype-theme/wallpaper/contents/images/1920x1080.svg",
  ]);
  expect(list.map((w) => w.name)).toEqual(["Blobs", "Slides", "1920x1080"]);
  expect(list[0].imageUrlDark).toBe("file:///usr/share/backgrounds/gnome/blobs-d.svg");
  expect(list[1].imageUrl).toEndWith("adwaita-timed.xml");
});
