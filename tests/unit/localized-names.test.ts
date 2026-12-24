import { describe, expect, test } from "bun:test";
import {
  localizedFolderTitle,
  localizedStringsFiles,
  parseBinaryPlist,
  parseLocalizedStrings,
  readLocalizedTitle,
} from "@/core/files/localized-names";

const utf16 = (s: string, bom: "le" | "be") => {
  const out = new Uint8Array(2 + s.length * 2);
  out.set(bom === "le" ? [0xff, 0xfe] : [0xfe, 0xff]);
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    out.set(bom === "le" ? [c & 255, c >> 8] : [c >> 8, c & 255], 2 + i * 2);
  }
  return out;
};
const enc = (s: string) => new TextEncoder().encode(s);

describe("localized names", () => {
  test("strings files in preference order", () => {
    expect(localizedStringsFiles("fr_CA.UTF-8")).toEqual(["fr_CA.strings", "fr.strings", "en.strings"]);
    expect(localizedStringsFiles("en-US")).toEqual(["en_US.strings", "en.strings"]);
  });

  test("text strings, UTF-8 and UTF-16, with comments and escapes", () => {
    const src = '/* c */\n"Documents" = "Dossi\\U00e9rs \\"x\\"";\n// more\nother = v;\n';
    for (const bytes of [enc(src), utf16(src, "le"), utf16(src, "be")]) {
      expect(parseLocalizedStrings(bytes)).toEqual({ Documents: 'Dossiérs "x"', other: "v" });
    }
  });

  test("XML plist", () => {
    const xml = '<?xml version="1.0"?><plist><dict><key>Docs</key><string>A &amp; B</string></dict></plist>';
    expect(parseLocalizedStrings(enc(xml))).toEqual({ Docs: "A & B" });
  });

  test("binary plist", () => {
    // {"Docs": "Écrits"} : objects 0 dict, 1 ascii key, 2 utf-16 value
    const bytes = new Uint8Array([
      ...enc("bplist00"),
      0xd1, 0x01, 0x02, // offset 8: dict of 1
      0x54, ...enc("Docs"), // offset 11: ascii string 4
      0x66, 0x00, 0xc9, 0x00, 0x63, 0x00, 0x72, 0x00, 0x69, 0x00, 0x74, 0x00, 0x73, // offset 16: utf16 6 chars "Écrits"
      0, 0, 0, 0, 0, 0, // padding
    ]);
    // 8+3 = 11, 11+5 = 16, 16+13 = 29 → table at 29
    const table = [8, 11, 16];
    const trailer = new Uint8Array(32);
    const tv = new DataView(trailer.buffer);
    trailer[6] = 1;
    trailer[7] = 1;
    tv.setBigUint64(8, 3n);
    tv.setBigUint64(16, 0n);
    tv.setBigUint64(24, BigInt(bytes.length - 6));
    // the padding is only a stand-in: rebuild without it
    const body = bytes.subarray(0, bytes.length - 6);
    tv.setBigUint64(24, BigInt(body.length));
    expect(parseBinaryPlist(new Uint8Array([...body, ...table, ...trailer]))).toEqual({ Docs: "Écrits" });
  });

  test("title falls back to the folder name without the suffix", () => {
    expect(localizedFolderTitle("Docs.localized", null)).toBe("Docs");
    expect(localizedFolderTitle("Docs.localized", { Docs: "Dossiers" })).toBe("Dossiers");
  });

  test("reads the first existing strings file", async () => {
    const files: Record<string, Uint8Array> = {
      "/d/Docs.localized/.localized/en.strings": enc('"Docs" = "Documents";'),
      "/d/Docs.localized/.localized/fr.strings": enc('"Docs" = "Documents FR";'),
    };
    const read = async (p: string) => files[p] ?? null;
    expect(await readLocalizedTitle("/d/Docs.localized", "Docs.localized", "fr_FR.UTF-8", read)).toBe("Documents FR");
    expect(await readLocalizedTitle("/d/Docs.localized", "Docs.localized", "de_DE", read)).toBe("Documents");
    expect(await readLocalizedTitle("/d/X.localized", "X.localized", "fr", read)).toBe("X");
  });
});
