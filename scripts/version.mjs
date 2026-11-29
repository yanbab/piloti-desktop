// The version a build carries: package.json's, then "-N" for the N commits
// since the release tag (0.10.9-3; -0 is the release itself). PILOTI_REVISION
// overrides N, for copies without git (scripts/vm-build.sh).
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

export function buildVersion(root = ROOT) {
  const { version } = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  let revision = process.env.PILOTI_REVISION;
  if (!revision) {
    try {
      revision = execFileSync("git", ["rev-list", "--count", `v${version}..HEAD`], {
        cwd: root,
        stdio: ["ignore", "pipe", "ignore"],
      })
        .toString()
        .trim();
    } catch {
      // no git, or the version isn't tagged yet
    }
  }
  return revision ? `${version}-${revision}` : version;
}

function git(root, args) {
  try {
    return execFileSync("git", args, { cwd: root, stdio: ["ignore", "pipe", "ignore"] })
      .toString()
      .trim();
  } catch {
    return "";
  }
}

// What a build was made from: branch, short commit and build time (ISO).
// PILOTI_BRANCH / PILOTI_COMMIT override, for detached checkouts (scripts/vm-try.sh)
// and copies without git.
export function buildInfo(root = ROOT) {
  const branch = process.env.PILOTI_BRANCH || git(root, ["branch", "--show-current"]);
  const commit = process.env.PILOTI_COMMIT || git(root, ["rev-parse", "--short", "HEAD"]);
  return { branch, commit, time: new Date().toISOString() };
}
