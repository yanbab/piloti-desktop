/** A command to run in Terminal, as one shell line. */
export function shellLine(argv: readonly string[]): string {
  return argv.map((a) => (/^[A-Za-z0-9_./:=+-]+$/.test(a) ? a : `'${a.replace(/'/g, "'\\''")}'`)).join(" ");
}

/** The command a `kitty -e …` line runs, else the line itself. */
export const commandInTerminal = (argv: readonly string[]): readonly string[] =>
  argv[0] === "kitty" && argv[1] === "-e" ? argv.slice(2) : argv;
