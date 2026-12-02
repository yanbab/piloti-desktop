import * as React from "react";
import { _ } from "@/core/util/i18n";

/** Pages are drawn at this scale for a zoom of 1 (CSS pixels per PDF point). */
const BASE_SCALE = 1.25;

/** Decodes a `data:` URL into bytes. */
function dataUrlBytes(url: string): Uint8Array {
  const body = url.slice(url.indexOf(",") + 1);
  return Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
}

/** A PDF as bytes, whether the host keeps it as a file, a data URL or a URL. */
export async function pdfBytes(source: Uint8Array | string): Promise<Uint8Array> {
  if (typeof source !== "string") return source;
  if (source.startsWith("data:")) return dataUrlBytes(source);
  return new Uint8Array(await (await fetch(source)).arrayBuffer());
}

/**
 * Pages of a PDF, drawn with pdf.js (loaded on first use, so the other apps
 * and image files don't pay for it). Pages render when they scroll into view.
 */
export const PdfView: React.FC<{ source: Uint8Array | string; zoom: number }> = ({ source, zoom }) => {
  const [pages, setPages] = React.useState<Array<{ width: number; height: number }>>([]);
  const [error, setError] = React.useState(false);
  const docRef = React.useRef<import("pdfjs-dist").PDFDocumentProxy | null>(null);
  const [doc, setDoc] = React.useState<import("pdfjs-dist").PDFDocumentProxy | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    setError(false);
    setPages([]);
    (async () => {
      const [pdfjs, worker, data] = await Promise.all([
        import("pdfjs-dist"),
        import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
        pdfBytes(source),
      ]);
      pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
      const loaded = await pdfjs.getDocument({ data: data.slice() }).promise;
      if (cancelled) {
        void loaded.destroy();
        return;
      }
      const sizes: Array<{ width: number; height: number }> = [];
      for (let i = 1; i <= loaded.numPages; i++) {
        const view = (await loaded.getPage(i)).getViewport({ scale: BASE_SCALE });
        sizes.push({ width: view.width, height: view.height });
      }
      if (cancelled) return;
      docRef.current = loaded;
      setDoc(loaded);
      setPages(sizes);
    })().catch(() => !cancelled && setError(true));
    return () => {
      cancelled = true;
      void docRef.current?.destroy();
      docRef.current = null;
      setDoc(null);
    };
  }, [source]);

  if (error) return <div className="text-ui-small text-ui-dim">{_("This PDF could not be opened.")}</div>;
  return (
    <div className="flex min-h-full flex-col items-center gap-3 p-4">
      {pages.map((size, i) => (
        <PdfPage key={i} doc={doc} index={i + 1} size={size} zoom={zoom} />
      ))}
    </div>
  );
};

const PdfPage: React.FC<{
  doc: import("pdfjs-dist").PDFDocumentProxy | null;
  index: number;
  size: { width: number; height: number };
  zoom: number;
}> = ({ doc, index, size, zoom }) => {
  const box = React.useRef<HTMLDivElement>(null);
  const canvas = React.useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = React.useState(false);

  React.useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(Boolean(entry?.isIntersecting)), {
      rootMargin: "600px 0px",
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  React.useEffect(() => {
    if (!doc || !visible || !canvas.current) return;
    const target = canvas.current;
    let cancelled = false;
    let task: { cancel(): void; promise: Promise<unknown> } | null = null;
    void doc.getPage(index).then((page) => {
      if (cancelled) return;
      const ratio = window.devicePixelRatio || 1;
      const viewport = page.getViewport({ scale: BASE_SCALE * zoom * ratio });
      target.width = Math.floor(viewport.width);
      target.height = Math.floor(viewport.height);
      task = page.render({ canvas: target, viewport });
      task.promise.catch(() => undefined);
    });
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [doc, index, visible, zoom]);

  return (
    <div
      ref={box}
      style={{ width: size.width * zoom, height: size.height * zoom }}
      className="shrink-0 bg-white shadow-xl"
    >
      <canvas ref={canvas} className="size-full" />
    </div>
  );
};
