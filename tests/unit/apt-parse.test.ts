import { describe, expect, it } from "bun:test";
import { appIdKey } from "@/core/packages/match";
import {
  parseDep11Ids,
  aptFailure,
  controlDescription,
  controlTags,
  formatBytes,
  looksLikeApp,
  markInstalledApps,
  PACKAGE_NAME_RE,
  parseAptSearch,
  parseAptSimulation,
  parseAptStatus,
  parseAptUpgradable,
  parseAptUris,
  parseControl,
  parseDesktopKeys,
  parseDpkgList,
  parseDpkgOwners,
  rankHits,
} from "@/core/packages/apt-parse";

// All from a Debian (sid) with Piloti, in a French session, asked in English.

describe("installed packages", () => {
  const LIST = [
    "bash\t5.3-4+b1\tyes\tii \tGNU Bourne Again SHell",
    "domicile\t1.3.1-1\tno\tii \tA Wayland compositor whose renderer is a web engine.",
    "libc6:amd64\t2.43-2\tno\tii \tGNU C Library: Shared libraries",
    "nautilus\t51.0.1-3\tno\tii \tfile manager and graphical shell for GNOME",
    "old-config\t1.0\tno\trc \tremoved, its configuration stays",
  ].join("\n");
  const OWNERS = `nautilus: /usr/share/applications/org.gnome.Nautilus.desktop
local diversion from: /usr/share/applications/domicile-settings.desktop
local diversion to: /usr/share/applications/domicile-settings.desktop.piloti-orig
domicile: /usr/share/applications/domicile-settings.desktop
caja: /usr/share/applications/caja-computer.desktop
`;
  const at = (file: string, lines: string[]) => lines.map((l) => `/usr/share/applications/${file}.desktop:${l}`);
  const KEYS = [
    ...at("caja-computer", ["[Desktop Entry]", "Name[fr]=Ordinateur", "Name=Computer", "Icon=computer", "Type=Application", "OnlyShowIn=MATE;", "NoDisplay=true"]),
    ...at("org.gnome.Nautilus", ["[Desktop Entry]", "Name[fr]=Fichiers", "Name=Files", "Icon=org.gnome.Nautilus", "Type=Application", "[Desktop Action new-window]", "Name=New Window"]),
  ].join("\n");

  it("lists those installed, protects the essential and the desktop's", () => {
    const list = parseDpkgList(LIST, "debian");
    expect(list.map((p) => [p.id, p.version, p.protection])).toEqual([
      ["bash", "5.3-4+b1", "essential"],
      ["domicile", "1.3.1-1", "desktop"],
      ["libc6:amd64", "2.43-2", undefined],
      ["nautilus", "51.0.1-3", undefined],
    ]);
  });

  it("finds the packages that bring an application, named in the user's language", () => {
    const apps = markInstalledApps(parseDpkgList(LIST, "debian"), parseDpkgOwners(OWNERS), parseDesktopKeys(KEYS, "fr"));
    expect(apps.filter((p) => p.kind === "app")).toEqual([
      expect.objectContaining({ id: "nautilus", name: "Fichiers", icon: "org.gnome.Nautilus", launchId: "org.gnome.Nautilus" }),
    ]);
  });

  it("diversions name no package", () => {
    expect([...parseDpkgOwners(OWNERS).values()]).toEqual(["nautilus", "domicile", "caja"]);
  });
});

describe("simulation", () => {
  it("an essential package that would go is reported", () => {
    const out = `The following packages will be REMOVED:
  bash
WARNING: The following essential packages will be removed.
This should NOT be done unless you know exactly what you are doing!
  bash
0 upgraded, 0 newly installed, 1 to remove and 32 not upgraded.
Remv bash [5.3-4+b1]`;
    expect(parseAptSimulation(out)).toEqual({
      changes: [{ name: "bash", change: "remove", from: "5.3-4+b1" }],
      essential: ["bash"],
    });
  });

  it("removals, upgrades and new packages, each once", () => {
    const out = `Remv piloti-desktop [0.29.0-1]
Remv domicile [1.3.1-1]
Inst libsystemd0 [263~rc2-1] (263~rc3-1 Debian:unstable [amd64]) [systemd:amd64 ]
Conf libsystemd0 (263~rc3-1 Debian:unstable [amd64]) [systemd:amd64 ]
Inst gimp-data (3.2.8-1 Debian:unstable [all])`;
    expect(parseAptSimulation(out).changes).toEqual([
      { name: "piloti-desktop", change: "remove", from: "0.29.0-1" },
      { name: "domicile", change: "remove", from: "1.3.1-1" },
      { name: "libsystemd0", change: "upgrade", from: "263~rc2-1", to: "263~rc3-1" },
      { name: "gimp-data", change: "install", to: "3.2.8-1" },
    ]);
  });

  it("adds up what is to download", () => {
    const out = `Reading package lists...
'http://deb.debian.org/debian/pool/main/g/gimp/gimp_3.2.8-1%2bb1_amd64.deb' gimp_3.2.8-1+b1_amd64.deb 7143876 SHA256:13e1
'http://deb.debian.org/debian/pool/main/a/a.deb' a.deb 124 SHA256:aa`;
    expect(parseAptUris(out)).toBe(7144000);
    expect(formatBytes(7144000)).toBe("7.1 MB");
  });
});

describe("available packages", () => {
  const RECORD = `Package: gimp
Version: 3.2.8-1+b1
Installed-Size: 33386
Description-fr: programme de manipulation d’image GIMP
 GIMP est un éditeur d'images perfectionné. Il permet d'éditer, d'améliorer
 et de retoucher des photos.
 .
 Nombreux formats.
Description-md5: 0c13253910a0a1bd77c64d38c07351a0
Homepage: https://www.gimp.org/
Tag: culture::TODO, interface::graphical,
 interface::x11, role::program, x11::application
Section: graphics
`;

  it("reads a record, its translated description and its tags", () => {
    const [record] = parseControl(RECORD);
    expect(record!.get("Homepage")).toBe("https://www.gimp.org/");
    expect(controlDescription(record!)).toEqual({
      summary: "programme de manipulation d’image GIMP",
      text: "GIMP est un éditeur d'images perfectionné. Il permet d'éditer, d'améliorer et de retoucher des photos.\nNombreux formats.",
    });
    expect(looksLikeApp("gimp", "graphics", controlTags(record!))).toBe(true);
  });

  it("libraries and data are not applications", () => {
    expect(looksLikeApp("gimp-data", "graphics", [])).toBe(false);
    expect(looksLikeApp("libgimp-3.0-0", "libs", [])).toBe(false);
    expect(looksLikeApp("htop", "utils", ["role::program", "interface::text-mode"])).toBe(false);
    expect(looksLikeApp("inkscape", "graphics", [])).toBe(true);
  });

  it("the named package first", () => {
    const hits = parseAptSearch("gir1.2-gimp-3.0 - Introspection data\ngimp-data - Data files for GIMP\ngimp - GNU Image Manipulation Program\n");
    expect(rankHits(hits, "gimp").map((h) => h.id)).toEqual(["gimp", "gimp-data", "gir1.2-gimp-3.0"]);
  });
});

it("updates have both versions", () => {
  const out = `Listing...
dbus-bin/unstable 1.16.6-2 amd64 [upgradable from: 1.16.6-1]
ghostscript/unstable 10.08.1~dfsg-1 amd64 [upgradable from: 10.08.0~dfsg-2]
`;
  expect(parseAptUpgradable(out)).toEqual([
    { id: "dbus-bin", name: "dbus-bin", version: "1.16.6-2", currentVersion: "1.16.6-1" },
    { id: "ghostscript", name: "ghostscript", version: "10.08.1~dfsg-1", currentVersion: "10.08.0~dfsg-2" },
  ]);
});

describe("apt's status lines", () => {
  it("download, dpkg and errors", () => {
    expect(parseAptStatus("dlstatus:1:20.5:Retrieving file 1 of 3")).toEqual({ kind: "download", percent: 20.5, text: "Retrieving file 1 of 3" });
    expect(parseAptStatus("pmstatus:gimp:42.5:Unpacking gimp (amd64)")).toEqual({ kind: "configure", percent: 42.5, text: "Unpacking gimp (amd64)" });
    expect(parseAptStatus("pmerror:gimp:60:post-installation script failed")).toEqual({ kind: "error", text: "gimp: post-installation script failed" });
    expect(parseAptStatus("Reading package lists...")).toBeNull();
  });

  it("says why it failed", () => {
    expect(aptFailure("E: Could not get lock /var/lib/dpkg/lock-frontend. It is held by process 812 (apt)")).toBe("locked");
    expect(aptFailure("E: dpkg was interrupted, you must manually run 'dpkg --configure -a' to correct the problem.")).toBe("interrupted");
    expect(aptFailure("E: Unable to locate package nosuchpkg")).toBe("missing");
    expect(aptFailure("Err:1 http://deb.debian.org  Temporary failure resolving 'deb.debian.org'")).toBe("offline");
    expect(aptFailure("E: something else")).toBeNull();
  });
});

it("a name is a name: no option, no path, no removal", () => {
  for (const name of ["gimp", "libstdc++6", "g++", "libc6:amd64", "7zip"]) expect(PACKAGE_NAME_RE.test(name)).toBe(true);
  for (const name of ["-y", "--purge", "vim-", "a b", "a;b", "$(id)", "../x", "/tmp/x.deb", "a\nb", "gimp/unstable", "gimp=1", "g*", ""])
    expect(PACKAGE_NAME_RE.test(name)).toBe(false);
});

describe("parseDep11Ids", () => {
  it("maps each component's id to its package, whatever their order", () => {
    const ids = parseDep11Ids(
      [
        "---",
        "ID: org.gimp.GIMP",
        "Package: gimp",
        "---",
        "Package: vlc",
        "ID: org.videolan.vlc.desktop",
        "---",
        "ID: 'org.example.Quoted'",
        "Package: quoted-app",
        "---",
        "ID: org.example.NoPackage",
        "---",
        "ID: org.example.Bad",
        "Package: -o",
      ].join("\n"),
    );
    expect(ids.get("org.gimp.gimp")).toBe("gimp");
    expect(ids.get(appIdKey("org.videolan.VLC"))).toBe("vlc");
    expect(ids.get("org.example.quoted")).toBe("quoted-app");
    expect(ids.has("org.example.nopackage")).toBe(false);
    expect(ids.has("org.example.bad")).toBe(false);
  });
});
