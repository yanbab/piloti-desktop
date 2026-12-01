/**
 * Apps of Folders' Applications view have no file of their own: dropped on a
 * folder or the desktop, they leave a link to their `.desktop` file.
 */

/** The link's file name: the app's name. */
export const appLinkName = (name: string): string =>
  `${name.replace(/\//g, "-").replace(/^[.\s]+/, "").trim() || "app"}.desktop`;
