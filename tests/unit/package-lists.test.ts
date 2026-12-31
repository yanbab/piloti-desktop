import { describe, expect, test } from "bun:test";
import fs from "node:fs";
import path from "node:path";
import { REPO_ROOT } from "../../scripts/build-deb.mjs";

// live-build reads a package list word by word: a comment after a package name is taken as more
// package names ("E: Unable to locate package Shell"), and the image build fails.
const LISTS = [
  "packaging/live-iso/config/package-lists/piloti.list.chroot",
  "packaging/live-iso/custom/packages.list",
];

describe("live-build package lists", () => {
  for (const file of LISTS) {
    test(`${file}: comments on their own lines, only package names elsewhere`, () => {
      const lines = fs.readFileSync(path.join(REPO_ROOT, file), "utf8").split("\n");
      lines.forEach((line, i) => {
        const text = line.trim();
        if (!text || text.startsWith("#")) return;
        for (const word of text.split(/\s+/)) {
          if (!/^[a-z0-9][a-z0-9+.\-]*(:[a-z0-9]+)?$/.test(word)) throw new Error(`${file}:${i + 1}: "${word}" is not a package name (a comment goes on its own line)`);
        }
      });
      expect(true).toBe(true);
    });
  }
});
