/** Numbers the shell's own windows, whoever opens them. */
let count = 1;

export const nextShellWindowNumber = (): number => ++count;
