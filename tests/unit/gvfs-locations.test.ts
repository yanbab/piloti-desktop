import { expect, test } from "bun:test";
import { classifyGioPrompt, gvfsFusePath, isRemoteLocation, isServerRoot, gvfsListing, loginFields, mountableLocation } from "@/core/files/gvfs-locations";

test("typed remote addresses", () => {
  expect(mountableLocation("smb://nas/share")).toBe("smb://nas/share");
  expect(mountableLocation(" SFTP://me@host/ ")).toBe("sftp://me@host/");
  expect(mountableLocation("ssh://host")).toBe("sftp://host");
  expect(mountableLocation("mtp://phone/")).toBe("mtp://phone/");
  expect(mountableLocation("smb:")).toBe("smb://");
  expect(mountableLocation("smb:nas/share")).toBe("smb://nas/share");
  expect(mountableLocation("smb:/nas")).toBe("smb://nas");
  expect(mountableLocation("blabla:")).toBeNull();
  expect(mountableLocation("blabla://")).toBe("blabla://");
  expect(mountableLocation("https://example.com")).toBeNull();
  expect(mountableLocation("file:///tmp")).toBeNull();
  expect(mountableLocation("apps://settings")).toBeNull();
  expect(mountableLocation("/home/me")).toBeNull();
});

test("computer and network listings", () => {
  expect(gvfsListing("computer://")).toBe("computer://");
  expect(gvfsListing("network:")).toBe("network://");
  expect(gvfsListing("smb://x")).toBeNull();
});

test("gio mount prompts", () => {
  expect(classifyGioPrompt("User [debian]: ")).toBe("user");
  expect(classifyGioPrompt("Domain [WORKGROUP]: ")).toBe("domain");
  expect(classifyGioPrompt("Password: ")).toBe("password");
  expect(classifyGioPrompt("Anonymous? (no) [no]")).toBe("anonymous");
  expect(classifyGioPrompt("Authentication Required")).toBeNull();
});

test("login fields", () => {
  expect(loginFields("smb://nas/", "user")).toEqual(["user", "domain", "password"]);
  expect(loginFields("sftp://me@host/", "password")).toEqual(["password"]);
});

test("finds a mounted location in the gvfs-fuse folder", () => {
  const dir = "/run/user/1000/gvfs";
  const names = ["sftp:host=nas,user=me", "smb-share:server=Nas,share=docs", "mtp:host=phone"];
  expect(gvfsFusePath(names, "sftp://me@nas/home/me/", dir)).toBe(`${dir}/sftp:host=nas,user=me/home/me`);
  expect(gvfsFusePath(names, "smb://nas/docs/a/b", dir)).toBe(`${dir}/smb-share:server=Nas,share=docs/a/b`);
  expect(gvfsFusePath(names, "smb://nas/other", dir)).toBeNull();
  expect(gvfsFusePath(names, "ftp://nas/", dir)).toBeNull();
});

test("a dav folder starts at its prefix", () => {
  const dir = "/run/user/1000/gvfs";
  const names = ["dav:host=localhost,port=8765,ssl=false,prefix=%2Fshare"];
  expect(gvfsFusePath(names, "dav://localhost:8765/share", dir)).toBe(`${dir}/${names[0]}`);
  expect(gvfsFusePath(names, "dav://localhost:8765/share/sub", dir)).toBe(`${dir}/${names[0]}/sub`);
});

test("remote locations and server roots", () => {
  expect(isRemoteLocation("smb://nas/share")).toBe(true);
  expect(isRemoteLocation("apps://")).toBe(false);
  expect(isRemoteLocation("computer:///x.drive")).toBe(false);
  expect(isRemoteLocation("/home/me")).toBe(false);
  expect(isServerRoot("smb://localhost/")).toBe(true);
  expect(isServerRoot("smb://nas/docs")).toBe(false);
  expect(isServerRoot("sftp://nas/")).toBe(false);
});
