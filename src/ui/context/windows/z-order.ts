/** The stacking order: each raise takes the next number. */
let top = 20;

export const nextZ = (): number => ++top;

/** The number the last raise took: the window with it is on top. */
export const currentTopZ = (): number => top;
