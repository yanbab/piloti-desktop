/**
 * Just enough of a terminal to read a program that redraws its progress in
 * place (flatpak, apt): printable text, `\r`, `\n`, cursor moves and erasing.
 * `reply` is how it answers the program: flatpak asks where the cursor is, and
 * without an answer never redraws its table as downloads finish.
 */
export function createTerminalScreen(cols: number, rows: number, reply?: (text: string) => void) {
  const lines: string[] = [""];
  let row = 0;
  let col = 0;
  /** An escape sequence cut at the end of a chunk. */
  let pending = "";
  const dirty = new Set<number>();

  const top = () => Math.max(0, lines.length - rows);
  const goTo = (next: number) => {
    row = Math.max(top(), next);
    while (lines.length <= row) lines.push("");
  };
  const put = (char: string) => {
    if (col >= cols) {
      col = 0;
      goTo(row + 1);
    }
    lines[row] = lines[row]!.slice(0, col).padEnd(col) + char + lines[row]!.slice(col + 1);
    dirty.add(row);
    col += 1;
  };
  const control = (args: string, final: string) => {
    const n = Number.parseInt(args, 10) || 0;
    const by = Math.max(1, n);
    if (final === "A" || final === "F") goTo(row - by);
    if (final === "B" || final === "E") goTo(row + by);
    if (final === "E" || final === "F") col = 0;
    if (final === "C") col = Math.min(cols - 1, col + by);
    if (final === "D") col = Math.max(0, col - by);
    if (final === "G") col = Math.min(cols - 1, by - 1);
    if (final === "H" || final === "f") {
      const [y = 1, x = 1] = args.split(";").map((v) => Number(v) || 1);
      goTo(top() + y - 1);
      col = x - 1;
    }
    if (final === "n" && args === "6") reply?.(`\x1b[${row - top() + 1};${Math.min(col, cols - 1) + 1}R`);
    if (final === "K") {
      lines[row] = n === 2 ? "" : n === 1 ? " ".repeat(col) + lines[row]!.slice(col) : lines[row]!.slice(0, col);
      dirty.add(row);
    }
    if (final === "J" && n === 0) {
      lines[row] = lines[row]!.slice(0, col);
      for (let i = row; i < lines.length; i++) {
        if (i > row) lines[i] = "";
        dirty.add(i);
      }
    }
  };

  return {
    /** Draws `chunk`; returns the lines it changed, oldest first. */
    write(chunk: string): { row: number; text: string }[] {
      const input = pending + chunk;
      pending = "";
      for (let i = 0; i < input.length; i++) {
        const char = input[i]!;
        if (char === "\x1b") {
          const rest = input.slice(i);
          // Titles and the like (OSC), then control sequences (CSI), then two-byte ones.
          const match = /^\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|^\x1b\[([0-9;?]*)[ -/]*([@-~])|^\x1b[^[\]]/.exec(rest);
          if (!match) {
            pending = rest;
            break;
          }
          if (match[2]) control(match[1] ?? "", match[2]);
          i += match[0].length - 1;
        } else if (char === "\r") col = 0;
        else if (char === "\n") {
          col = 0;
          goTo(row + 1);
        } else if (char === "\b") col = Math.max(0, col - 1);
        else if (char === "\t") col = Math.min(cols - 1, (Math.floor(col / 8) + 1) * 8);
        else if (char >= " ") put(char);
      }
      const changed = [...dirty].sort((a, b) => a - b).map((r) => ({ row: r, text: lines[r]!.trimEnd() }));
      dirty.clear();
      return changed.filter((line) => line.text !== "");
    },
  };
}
