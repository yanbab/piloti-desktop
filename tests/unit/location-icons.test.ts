import { expect, test } from "bun:test";
import { locationIcons, locationKind } from "@/core/files/location-icons";

const entry = (over: Partial<Parameters<typeof locationKind>[0]>) => ({
  id: "x", name: "x", path: null, uri: null, device: null, ...over,
});

test("what a Computer or Network entry is", () => {
  expect(locationKind(entry({ path: "/" }))).toBe("root");
  expect(locationKind(entry({ id: "sr0.drive", name: "VMware Virtual IDE CDROM Drive", device: "/dev/sr0" }))).toBe("disc");
  expect(locationKind(entry({ name: "VMware Virtual NVMe Disk", device: "/dev/nvme0n1" }))).toBe("disk");
  expect(locationKind(entry({ path: "/media/user/STICK" }))).toBe("removable");
  expect(locationKind(entry({ id: "dnssd-server-DEBIAN._smb._tcp", uri: "smb://192.168.1.2:445/" }))).toBe("server");
  expect(locationKind(entry({ uri: "smb://nas/docs" }))).toBe("share");
});

test("each kind has icon names", () => {
  expect(locationIcons("disc")[0]).toBe("drive-optical");
  expect(locationIcons("server")[0]).toBe("network-server");
});
