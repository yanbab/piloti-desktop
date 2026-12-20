/**
 * `/usr/bin` of piloti-webos: piloti-shell scripts, one per command, seeded
 * into the browser VFS (`vfs-seed.ts`) so they can be listed, read and edited.
 * The Terminal runs `/usr/bin/<name>` for `<name>` (`apps/terminal/piloti-bin.ts`).
 * Scripts use `args`, `vfs`, `resolve`, `getopt`, `table`, `ansi` and `builtin`
 * (see docs/API.md, "Command scripts").
 */
export const BIN_DIR = "/usr/bin";

/** Every command of the standard set; a test keeps it equal to what `createWebOs` registers. */
export const WEBOS_COMMAND_NAMES: readonly string[] = [
  "cat", "cp", "echo", "ln", "ls", "mkdir", "mv", "pwd", "rm", "rmdir", "touch", "uname", "which",
];

export const inBin = (path: string) => path === BIN_DIR || path.startsWith(`${BIN_DIR}/`);

/** The scripts are kept free of backticks and `${`, so they read as written. */
const script = (usage: string, body: string) =>
  [
    "#!/usr/bin/env piloti-shell",
    `# ${usage}`,
    "# This file is the command: edit it, save, and run it again.",
    "# It gets its words in `args` and prints what it returns. See `help`.",
    "",
    body.trim(),
    "",
  ].join("\n");

/** Runs the shell's own command, as is: copy its file elsewhere to change it. */
const builtin = (name: string, usage: string) =>
  script(usage, String.raw`
# The work is done by the shell's built-in command.
return builtin.NAME(...args)
`.replace("NAME", name));

const LS = String.raw`
const { flags, rest } = getopt(args, "aAl1h")
const hidden = flags.has("a") || flags.has("A")

// The usual LS_COLORS.
const colorOf = (entry) =>
  entry.isSymlink ? "01;36"
  : entry.kind === "directory" ? "01;34"
  : /\.(tar|t?gz|zip|xz|bz2|zst|7z|rar|deb|rpm|jar)$/i.test(entry.name) ? "01;31"
  : /\.(png|jpe?g|gif|webp|svg|bmp|ico|tiff?|mp4|mkv|webm|mov|avi)$/i.test(entry.name) ? "01;35"
  : /\.(mp3|ogg|oga|opus|flac|wav|m4a|aac)$/i.test(entry.name) ? "00;36"
  : ""
const printable = (text) => text.replace(/[\x00-\x1f\x7f-\x9f]/g, "?")
const slash = (entry) => (entry.kind === "directory" ? "/" : "")

const humanSize = (bytes) => {
  let value = bytes
  let unit = ""
  for (const next of ["K", "M", "G", "T"]) {
    if (value < 1024) break
    value /= 1024
    unit = next
  }
  return unit ? (value < 10 ? value.toFixed(1) : Math.round(value)) + unit : String(bytes)
}

// The time for the last six months, else the year.
const lsDate = (ms) => {
  if (ms === undefined) return ""
  const date = new Date(ms)
  const two = (n) => String(n).padStart(2, "0")
  const month = date.toLocaleString("en", { month: "short" })
  const recent = Math.abs(Date.now() - ms) < 182 * 86400000
  const last = recent ? two(date.getHours()) + ":" + two(date.getMinutes()) : " " + date.getFullYear()
  return month + " " + String(date.getDate()).padStart(2) + " " + last
}

const show = async (entries) => {
  if (!flags.has("l")) return entries.map((e) => ansi(colorOf(e), printable(e.name)) + slash(e)).join("\n")
  const rows = []
  for (const entry of entries) {
    const stat = await vfs.stat(entry.path).catch(() => null)
    const size = stat?.size === undefined ? "-" : flags.has("h") ? humanSize(stat.size) : String(stat.size)
    const target = entry.isSymlink && stat ? " -> " + stat.realPath : ""
    rows.push({
      type: entry.isSymlink ? "link" : entry.kind === "directory" ? "dir" : "file",
      size,
      modified: lsDate(stat?.modifiedMs),
      name: printable(entry.name + slash(entry) + target),
    })
  }
  return table(rows, (text, row, key) => (key === "name" ? ansi(colorOf(entries[row]), text) : text))
}

const files = []
const folders = []
for (const target of rest.length ? rest : ["."]) {
  const path = resolve(target)
  const stat = await vfs.stat(path)
  if (!stat) throw new Error(target + ": no such file or folder")
  if (stat.kind === "directory") folders.push({ target, path })
  else {
    const entry = ((await vfs.list(path.slice(0, path.lastIndexOf("/")) || "/")) ?? []).find((e) => e.path === path)
    files.push({ name: target, path, kind: "file", isSymlink: entry?.isSymlink })
  }
}
const blocks = files.length ? [await show(files)] : []
for (const { target, path } of folders) {
  const entries = ((await vfs.list(path)) ?? [])
    .filter((e) => hidden || !e.name.startsWith("."))
    .sort((a, b) => a.name.localeCompare(b.name))
  const text = await show(entries)
  blocks.push(rest.length > 1 ? printable(target) + ":\n" + text : text)
}
return blocks.join(rest.length > 1 ? "\n\n" : "\n")
`;

const CAT = String.raw`
if (!args.length) throw new Error("missing operand")
const texts = []
for (const file of args) {
  const stat = await vfs.stat(resolve(file))
  if (!stat) throw new Error(file + ": no such file or folder")
  if (stat.kind === "directory") throw new Error(file + " is a folder")
  texts.push((await vfs.readText(resolve(file))) ?? "")
}
return texts.join("")
`;

const ECHO = String.raw`
// Words may be JavaScript values ($x, {...}): objects print as JSON.
return args.map((word) => (typeof word === "object" ? JSON.stringify(word) : String(word))).join(" ")
`;

const PWD = String.raw`
return builtin.pwd()
`;

const TOUCH = String.raw`
if (!args.length) throw new Error("missing operand")
for (const file of args) {
  // An existing file is left alone: the demo's files keep no access times.
  if (!(await vfs.stat(resolve(file)))) await vfs.write(resolve(file), "")
}
`;

const MKDIR = String.raw`
const { flags, rest } = getopt(args, "p")
if (!rest.length) throw new Error("missing operand")
for (const dir of rest) {
  const path = resolve(dir)
  if (!flags.has("p")) {
    if (await vfs.stat(path)) throw new Error(dir + " already exists")
    if (!(await vfs.stat(path.slice(0, path.lastIndexOf("/")) || "/"))) throw new Error(dir + ": no such parent folder")
  }
  await vfs.createDir(path)
}
`;

const RMDIR = String.raw`
if (!args.length) throw new Error("missing operand")
for (const dir of args) {
  const entries = await vfs.list(resolve(dir))
  if (!entries) throw new Error(dir + ": no such folder")
  if (entries.length) throw new Error(dir + " is not empty")
}
// The built-in refuses to delete the home folder or the one we are in.
return builtin.rmdir(...args)
`;

const UNAME = String.raw`
const { flags } = getopt(args, "srmna")
const fields = { s: "piloti-webos", n: "piloti", r: "@RELEASE@", m: "wasm" }
if (flags.has("a")) return Object.values(fields).join(" ")
const asked = "snrm".split("").filter((flag) => flags.has(flag))
return (asked.length ? asked : ["s"]).map((flag) => fields[flag]).join(" ")
`;

const WHICH = String.raw`
if (!args.length) throw new Error("missing operand")
const lines = []
for (const name of args) {
  const path = "/usr/bin/" + name
  if ((await vfs.stat(path))?.kind === "file") lines.push(path)
  else if (Object.hasOwn(builtin, name)) lines.push(name + ": shell built-in command")
  else lines.push(name + " not found")
}
return lines.join("\n")
`;

/** The stock scripts by name. `release` is `uname -r`. */
export function binScripts(release: string): Record<string, string> {
  return {
    cat: script("cat file...: print files", CAT),
    cp: builtin("cp", "cp [-r] source... target: copy"),
    echo: script("echo word...: print words", ECHO),
    ln: builtin("ln", "ln -s target link: make a symbolic link"),
    ls: script("ls [-aAlh1] [path...]: list folders", LS),
    mkdir: script("mkdir [-p] dir...: create folders", MKDIR),
    mv: builtin("mv", "mv source... target: move or rename"),
    pwd: script("pwd: print the current folder", PWD),
    rm: builtin("rm", "rm [-rf] path...: delete for good"),
    rmdir: script("rmdir dir...: delete empty folders", RMDIR),
    touch: script("touch file...: create empty files", TOUCH),
    uname: script("uname [-asnrm]: name the system", UNAME.replace("@RELEASE@", release)),
    which: script("which name...: where a command is", WHICH),
  };
}
