export type ConsoleSectionId = "tests" | "data" | "rendering";

export const SECTION_IDS: readonly ConsoleSectionId[] = ["tests", "data", "rendering"];

/** Also the section ids saved or sent by older versions. */
export function resolveConsoleSection(id: string | null | undefined): ConsoleSectionId | null {
  switch (id) {
    case "tests":
    case "data":
    case "rendering":
      return id;
    case "tools":
    case "advanced":
    case "apps":
      return "tests";
    case "registry":
    case "state":
    case "storage":
      return "data";
    case "performance":
    case "inspector":
      return "rendering";
    default:
      return null;
  }
}
