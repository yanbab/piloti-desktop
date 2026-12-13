// What ships in rootfs, for the browser demo: it is served as `__fs/`
// (by the dev server, and copied into the web build), with an index because
// HTTP has no folder listing.
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
export const DATA_FILES_DIR = path.join(ROOT, "rootfs");

/** `{ dirs, files, sizes }`: every folder, file, and byte size (`/usr/bin/piloti`). */
export function indexDataFiles(root = DATA_FILES_DIR) {
  const dirs = [];
  const files = [];
  const sizes = {};
  const walk = (dir, vfsDir) => {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
      // .gitkeep only makes git keep a folder that ships empty.
      if (entry.name === ".DS_Store" || entry.name === ".gitkeep") continue;
      const fullPath = path.join(dir, entry.name);
      const vfsPath = `${vfsDir}/${entry.name}`;
      if (entry.isDirectory()) {
        dirs.push(vfsPath);
        walk(fullPath, vfsPath);
      } else if (entry.isFile()) {
        files.push(vfsPath);
        sizes[vfsPath] = fs.statSync(fullPath).size;
      }
    }
  };
  walk(root, "");
  return { dirs, files, sizes };
}
