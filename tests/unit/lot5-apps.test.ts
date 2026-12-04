import { describe, expect, it } from "bun:test";
import { EditorState, type TransactionSpec } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import {
  clampTerminalFontSize,
  findTerminalMatches,
  findUrlsInLine,
  stepTerminalMatch,
} from "@/ui/apps/terminal/terminal-utils";
import { replaceAllMatches, replaceCurrentMatch } from "@/ui/apps/texts/find-extension";
import {
  decodeBase64DataUrlBytes,
  imageFormatLabel,
  isNavigableImageName,
  parseJpegExif,
  sortImageSiblings,
} from "@/ui/apps/images/image-utils";

function makeFakeView(initialDoc: string, selection?: { anchor: number; head?: number }) {
  let state = EditorState.create({
    doc: initialDoc,
    ...(selection ? { selection } : {}),
  });
  const view = {
    get state() {
      return state;
    },
    dispatch(spec: TransactionSpec) {
      state = state.update(spec).state;
    },
  } as unknown as EditorView;
  return {
    view,
    text: () => state.doc.toString(),
    sel: () => ({ from: state.selection.main.from, to: state.selection.main.to }),
  };
}

/** Builds a minimal synthetic JPEG containing an EXIF APP1 segment for parser tests. */
function buildTestJpegExif({
  littleEndian,
  make,
  model,
  iso,
  exposureNum,
  exposureDen,
  fNum,
  fDen,
}: {
  littleEndian: boolean;
  make: string;
  model: string;
  iso: number;
  exposureNum: number;
  exposureDen: number;
  fNum: number;
  fDen: number;
}): Uint8Array {
  const buf = new ArrayBuffer(256);
  const view = new DataView(buf);
  const bytes = new Uint8Array(buf);
  // JPEG SOI + APP1 marker + length
  view.setUint16(0, 0xffd8, false);
  view.setUint16(2, 0xffe1, false);
  view.setUint16(4, 240, false);
  // "Exif\0\0" at offset 6..11; TIFF header starts at offset 12
  bytes.set([0x45, 0x78, 0x69, 0x66, 0x00, 0x00], 6);
  const tiff = 12;
  bytes[tiff] = littleEndian ? 0x49 : 0x4d;
  bytes[tiff + 1] = littleEndian ? 0x49 : 0x4d;
  view.setUint16(tiff + 2, 42, littleEndian);
  view.setUint32(tiff + 4, 8, littleEndian); // IFD0 at TIFF+8

  const ifd0 = tiff + 8;
  view.setUint16(ifd0, 3, littleEndian); // 3 entries: Make, Model, ExifIFD
  let dataCursor = ifd0 + 2 + 3 * 12 + 4;

  const writeAsciiEntry = (slot: number, tag: number, value: string) => {
    const entry = ifd0 + 2 + slot * 12;
    const raw = [...value].map((c) => c.charCodeAt(0)).concat(0);
    view.setUint16(entry, tag, littleEndian);
    view.setUint16(entry + 2, 2, littleEndian);
    view.setUint32(entry + 4, raw.length, littleEndian);
    if (raw.length <= 4) {
      bytes.set(raw, entry + 8);
    } else {
      view.setUint32(entry + 8, dataCursor - tiff, littleEndian);
      bytes.set(raw, dataCursor);
      dataCursor += raw.length;
    }
  };

  writeAsciiEntry(0, 0x010f, make);
  writeAsciiEntry(1, 0x0110, model);

  // Sub-IFD starts at even offset
  if (dataCursor % 2 === 1) dataCursor += 1;
  const subIfd = dataCursor;
  const ptrEntry = ifd0 + 2 + 2 * 12;
  view.setUint16(ptrEntry, 0x8769, littleEndian);
  view.setUint16(ptrEntry + 2, 4, littleEndian);
  view.setUint32(ptrEntry + 4, 1, littleEndian);
  view.setUint32(ptrEntry + 8, subIfd - tiff, littleEndian);

  view.setUint16(subIfd, 3, littleEndian); // ISO, ExposureTime, FNumber
  let subData = subIfd + 2 + 3 * 12 + 4;

  // ISO (SHORT)
  const isoEntry = subIfd + 2;
  view.setUint16(isoEntry, 0x8827, littleEndian);
  view.setUint16(isoEntry + 2, 3, littleEndian);
  view.setUint32(isoEntry + 4, 1, littleEndian);
  view.setUint16(isoEntry + 8, iso, littleEndian);

  // ExposureTime (RATIONAL)
  const expEntry = subIfd + 2 + 12;
  view.setUint16(expEntry, 0x829a, littleEndian);
  view.setUint16(expEntry + 2, 5, littleEndian);
  view.setUint32(expEntry + 4, 1, littleEndian);
  view.setUint32(expEntry + 8, subData - tiff, littleEndian);
  view.setUint32(subData, exposureNum, littleEndian);
  view.setUint32(subData + 4, exposureDen, littleEndian);
  subData += 8;

  // FNumber (RATIONAL)
  const fnEntry = subIfd + 2 + 24;
  view.setUint16(fnEntry, 0x829d, littleEndian);
  view.setUint16(fnEntry + 2, 5, littleEndian);
  view.setUint32(fnEntry + 4, 1, littleEndian);
  view.setUint32(fnEntry + 8, subData - tiff, littleEndian);
  view.setUint32(subData, fNum, littleEndian);
  view.setUint32(subData + 4, fDen, littleEndian);

  return bytes;
}

describe("terminal helpers", () => {
  it("clamps terminal font size across scale and zoom deltas", () => {
    expect(clampTerminalFontSize(13, 0)).toBe(13);
    expect(clampTerminalFontSize(13, -10)).toBe(8);
    expect(clampTerminalFontSize(13, 50)).toBe(32);
    expect(clampTerminalFontSize(NaN, 2)).toBe(15);
  });

  it("finds and steps matches across terminal buffer lines", () => {
    const lines = [
      "Welcome to Piloti Shell",
      "error: cannot open file",
      "another ERROR on this line",
    ];
    const buffer = {
      length: lines.length,
      getLine: (y: number) => (lines[y] !== undefined ? { translateToString: () => lines[y]! } : undefined),
    };
    const matches = findTerminalMatches(buffer, "error");
    expect(matches).toEqual([
      { row: 1, col: 0, length: 5 },
      { row: 2, col: 8, length: 5 },
    ]);
    expect(stepTerminalMatch(matches, -1, true)).toBe(0);
    expect(stepTerminalMatch(matches, 0, true)).toBe(1);
    expect(stepTerminalMatch(matches, 1, true)).toBe(0);
    expect(stepTerminalMatch(matches, 0, false)).toBe(1);
    expect(stepTerminalMatch([], 0, true)).toBe(-1);
  });

  it("detects clickable URLs and strips trailing punctuation cleanly", () => {
    const found = findUrlsInLine("See (https://example.com/docs/a_(b)), or http://localhost:5173/path.");
    expect(found).toEqual([
      { startCol: 6, endCol: 35, url: "https://example.com/docs/a_(b)" },
      { startCol: 42, endCol: 67, url: "http://localhost:5173/path" },
    ]);
  });
});

describe("texts find & replace helpers", () => {
  it("replaces current or next match and advances to the following match", () => {
    const { view, text, sel } = makeFakeView("foo bar foo baz foo", { anchor: 0, head: 3 });
    expect(replaceCurrentMatch(view, "foo", "qux")).toBe(true);
    expect(text()).toBe("qux bar foo baz foo");
    expect(sel()).toEqual({ from: 8, to: 11 });

    expect(replaceCurrentMatch(view, "foo", "qux")).toBe(true);
    expect(text()).toBe("qux bar qux baz foo");
    expect(sel()).toEqual({ from: 16, to: 19 });
  });

  it("replaces all matches in a single transaction", () => {
    const { view, text } = makeFakeView("Alpha alpha ALPHA");
    expect(replaceAllMatches(view, "alpha", "beta")).toBe(3);
    expect(text()).toBe("beta beta beta");
    expect(replaceAllMatches(view, "missing", "x")).toBe(0);
  });
});

describe("images helpers", () => {
  it("filters and naturally sorts sibling image paths", () => {
    const siblings = sortImageSiblings([
      { name: "photo10.png", path: "/p/photo10.png", kind: "file" },
      { name: "notes.txt", path: "/p/notes.txt", kind: "file" },
      { name: "subdir", path: "/p/subdir", kind: "directory" },
      { name: "photo2.JPG", path: "/p/photo2.JPG", kind: "file" },
      { name: "doc.pdf", path: "/p/doc.pdf", kind: "file" },
      { name: "diagram.svg", path: "/p/diagram.svg", kind: "file" },
    ]);
    expect(siblings).toEqual(["/p/diagram.svg", "/p/photo2.JPG", "/p/photo10.png"]);
    expect(isNavigableImageName("cover.webp")).toBe(true);
    expect(isNavigableImageName("manual.pdf")).toBe(false);
    expect(imageFormatLabel("/p/photo.jpeg")).toBe("JPEG");
    expect(imageFormatLabel("/p/icon.webp")).toBe("WebP");
  });

  it("parses little-endian and big-endian JPEG EXIF metadata safely", () => {
    const leBytes = buildTestJpegExif({
      littleEndian: true,
      make: "Fujifilm",
      model: "X-T5",
      iso: 400,
      exposureNum: 1,
      exposureDen: 250,
      fNum: 28,
      fDen: 10,
    });
    expect(parseJpegExif(leBytes)).toEqual({
      make: "Fujifilm",
      model: "X-T5",
      iso: 400,
      exposureTime: "1/250 s",
      aperture: "f/2.8",
    });

    const beBytes = buildTestJpegExif({
      littleEndian: false,
      make: "Leica",
      model: "Q3",
      iso: 100,
      exposureNum: 2,
      exposureDen: 1,
      fNum: 20,
      fDen: 10,
    });
    expect(parseJpegExif(beBytes)).toEqual({
      make: "Leica",
      model: "Q3",
      iso: 100,
      exposureTime: "2 s",
      aperture: "f/2",
    });

    expect(parseJpegExif(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBeNull();
    expect(decodeBase64DataUrlBytes("data:image/jpeg;base64,AQI=")).toEqual(new Uint8Array([1, 2]));
    expect(decodeBase64DataUrlBytes("https://example.com/a.jpg")).toBeNull();
  });
});

