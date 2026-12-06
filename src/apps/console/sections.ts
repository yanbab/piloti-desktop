export type ConsoleSectionId = "tools" | "registry" | "performance";

export const SECTION_IDS: readonly ConsoleSectionId[] = ["tools", "registry", "performance"];

/** Section ids saved or sent by older versions (Advanced, Infos, State, Apps, Storage). */
export function resolveConsoleSection(id: string | null | undefined): ConsoleSectionId | null {
  switch (id) {
    case "tools":
    case "registry":
    case "performance":
      return id;
    case "advanced":
      return "tools";
    case "state":
    case "storage":
      return "registry";
    case "inspector":
    case "apps":
      return "performance";
    default:
      return null;
  }
}

