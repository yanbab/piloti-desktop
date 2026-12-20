// Terminal Screen — a fun experiment after the Amiga's screens and RISC OS.
//
// A second screen sits above the desktop. Pull the menu bar down: the whole
// desktop (bar, windows, Dock, Overview) slides down as one, unscaled, and a
// black screen with a terminal shows above the bar, which is the edge between
// the two screens. Push the bar back up to close it. The same terminal on
// every workspace.
//
//   drag the menu bar            pull the screen down, or push it back
//   double-click the menu bar    open or close it
//   Super+`                      open or close it

const CHORD = "Meta+grave";

export function activate(ctx) {
  const screen = ctx.screens.setBackScreen({ id: "terminal", content: "terminal" });

  ctx.commands.register({
    id: "toggle",
    title: "Terminal Screen",
    keywords: "terminal screen quake amiga console drop down",
    run: () => screen.toggle(),
  });

  const { keyboard } = ctx.piloti;
  try {
    keyboard.grab(CHORD);
    ctx.onCleanup(() => keyboard.ungrab(CHORD));
  } catch {
    // No compositor to grab from.
  }
  const off = keyboard.on("shortcut", ({ chord }) => {
    if (chord === CHORD) screen.toggle();
  });
  ctx.onCleanup(off);
}
