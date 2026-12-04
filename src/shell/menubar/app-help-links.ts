export const PILOTI_ISSUES_URL = "https://github.com/yanbab/piloti-desktop/issues/new";

/** The Help menu's report link: a new issue titled `<app> issue`. */
export function buildIssueUrl(appName: string): string {
  const name = appName.trim() || "Piloti Desktop";
  return `${PILOTI_ISSUES_URL}?title=${encodeURIComponent(`${name} issue`)}`;
}
