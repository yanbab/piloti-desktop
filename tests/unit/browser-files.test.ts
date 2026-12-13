import { expect, test } from "bun:test";
import { fileUrl, planBrowserDrop } from "@/core/windows/browser-files";

test("files dropped on the Browser: one in the tab, the others beside, the rest in their apps", () => {
  expect(planBrowserDrop(["/a/Folder", "/a/one.JPG", "/a/phone.heic", "/a/two.pdf", "/a/three.webm", "/a/voice.aiff"])).toEqual({
    here: "/a/one.JPG",
    tabs: ["/a/two.pdf", "/a/three.webm"],
    elsewhere: ["/a/Folder", "/a/phone.heic", "/a/voice.aiff"],
  });
  expect(planBrowserDrop(["/a/Folder"]).here).toBeUndefined();
});

test("a path with #, ? or % is still the file's address", () => {
  expect(fileUrl("/a b/50%#1?é.png")).toBe("file:///a%20b/50%25%231%3F%C3%A9.png");
});
