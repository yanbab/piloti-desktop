import { expect, test } from "bun:test";
import { parseGioAttributes, parseGioComputerList, parseGioLocalPath } from "@/platform/native/gio";

test("lists mounted volumes with their mount point and unmounted ones without", () => {
  const out = [
    "root.link\t0\t(shortcut)\tstandard::display-name=File System\tstandard::target-uri=file:///",
    "usb%20stick.mount\t0\t(shortcut)\tstandard::display-name=USB STICK\tstandard::target-uri=file:///media/user/USB%20STICK",
    "sdb1.volume\t0\t(shortcut)\tstandard::display-name=Data",
    "",
  ].join("\n");
  expect(parseGioComputerList(out)).toEqual([
    { id: "root.link", name: "File System", path: "/", uri: "file:///", device: null },
    { id: "usb%20stick.mount", name: "USB STICK", path: "/media/user/USB STICK", uri: "file:///media/user/USB%20STICK", device: null },
    { id: "sdb1.volume", name: "Data", path: null, uri: null, device: null },
  ]);
});

test("ignores a line without columns", () => {
  expect(parseGioComputerList("nonsense\n")).toEqual([]);
});

test("lists network locations by uri and finds the gvfs-fuse folder", () => {
  const out = "smb-server.desktop\t0\t(shortcut)\tstandard::display-name=NAS\tstandard::target-uri=smb://nas/\n";
  expect(parseGioComputerList(out)).toEqual([{ id: "smb-server.desktop", name: "NAS", path: null, uri: "smb://nas/", device: null }]);
  const info = "display name: nas\nlocal path: /run/user/1000/gvfs/smb-share:server=nas\nuri: smb://nas/\n";
  expect(parseGioLocalPath(info)).toBe("/run/user/1000/gvfs/smb-share:server=nas");
  expect(parseGioLocalPath("uri: smb://nas/\n")).toBeNull();
});

test("reads attributes separated by spaces, values with spaces included", () => {
  const out = [
    "VMware%20Virtual%20IDE%20CDROM%20Drive.drive\t0\t(shortcut)\tstandard::display-name=VMware Virtual IDE CDROM Drive mountable::unix-device-file=/dev/sr0",
    "dnssd-server-DEBIAN._smb._tcp\t0\t(shortcut)\tstandard::display-name=DEBIAN standard::target-uri=smb://192.168.162.236:445/",
  ].join("\n");
  const [cd, nas] = parseGioComputerList(out);
  expect(cd).toMatchObject({ name: "VMware Virtual IDE CDROM Drive", device: "/dev/sr0", uri: null });
  expect(nas).toMatchObject({ name: "DEBIAN", uri: "smb://192.168.162.236:445/", path: null });
  expect(parseGioAttributes("a::b=x y c::d=z")).toEqual({ "a::b": "x y", "c::d": "z" });
});
