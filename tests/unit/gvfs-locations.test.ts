import { expect, test } from "bun:test";
import { classifyGioPrompt, gvfsListing, loginFields, mountableLocation } from "@/core/files/gvfs-locations";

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
