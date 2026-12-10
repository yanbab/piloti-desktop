import * as React from "react";
import type { AccentColorId } from "@/core/data/catalog";

const colored = () => document.documentElement.dataset.coloredIcons !== "false";

function watch(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributeFilter: ["data-colored-icons"] });
  return () => observer.disconnect();
}

/** The accent of a drawn icon: the default blue when "Colored icons" is off. */
export function useIconAccent(accent: AccentColorId | undefined): AccentColorId | undefined {
  return React.useSyncExternalStore(watch, colored, () => true) ? accent : "blue";
}
