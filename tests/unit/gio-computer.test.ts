import { expect, test } from "bun:test";
import { parseGioComputerList } from "@/platform/native/gio";

test("lists mounted volumes with their mount point and unmounted ones without", () => {
  const out = [
    "root.link\t0\t(shortcut)\tstandard::display-name=File System\tstandard::target-uri=file:///",
    "usb%20stick.mount\t0\t(shortcut)\tstandard::display-name=USB STICK\tstandard::target-uri=file:///media/user/USB%20STICK",
    "sdb1.volume\t0\t(shortcut)\tstandard::display-name=Data",
    "",
  ].join("\n");
  expect(parseGioComputerList(out)).toEqual([
    { name: "File System", path: "/" },
    { name: "USB STICK", path: "/media/user/USB STICK" },
    { name: "Data", path: null },
  ]);
});

test("ignores a line without columns", () => {
  expect(parseGioComputerList("nonsense\n")).toEqual([]);
});
