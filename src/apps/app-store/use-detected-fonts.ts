import * as React from "react";
import type { Piloti } from "@/platform/shared/piloti";
import { listInstalledFontFamilies } from "@/platform/shared/system-commands";

export interface DetectedFontFamily {
  family: string;
  source: "Document" | "System";
}

function collectDocumentFonts(): DetectedFontFamily[] {
  const byLower = new Map<string, DetectedFontFamily>();
  if (typeof document !== "undefined" && "fonts" in document) {
    try {
      for (const face of document.fonts) {
        const family = face.family.replace(/^["']|["']$/g, "").trim();
        if (family && !byLower.has(family.toLowerCase())) {
          byLower.set(family.toLowerCase(), { family, source: "Document" });
        }
      }
    } catch {
      // ignore document.fonts errors
    }
  }
  return Array.from(byLower.values());
}

/** Collects document fonts immediately and merges system fonts from `fc-list` on Linux. */
export function useDetectedFonts(piloti: Piloti, systemServices: boolean): DetectedFontFamily[] {
  const [detectedFontFamilies, setDetectedFontFamilies] = React.useState<DetectedFontFamily[]>([]);

  React.useEffect(() => {
    let cancelled = false;
    setDetectedFontFamilies(collectDocumentFonts());

    if (systemServices) {
      void (async () => {
        try {
          const families = await listInstalledFontFamilies(piloti);
          if (cancelled || families.length === 0) return;
          const byLower = new Map<string, DetectedFontFamily>();
          for (const item of collectDocumentFonts()) {
            byLower.set(item.family.toLowerCase(), item);
          }
          for (const family of families) {
            const key = family.toLowerCase();
            if (!byLower.has(key)) byLower.set(key, { family, source: "System" });
          }
          if (!cancelled) {
            setDetectedFontFamilies(Array.from(byLower.values()));
          }
        } catch {
          // ignore fc-list failures
        }
      })();
    }

    return () => {
      cancelled = true;
    };
  }, [piloti, systemServices]);

  return detectedFontFamilies;
}

