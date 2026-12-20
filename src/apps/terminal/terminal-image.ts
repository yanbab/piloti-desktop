/** A picture file as sixel text, for `img` and `cat` in the Terminal. */
import { encodeSixel, fitImage } from "@/core/terminal/sixel";

export const IMAGE_FILE = /\.(png|jpe?g|gif|webp|svg|bmp|ico|avif)$/i;
const MIME: Record<string, string> = { svg: "image/svg+xml", jpg: "image/jpeg", ico: "image/x-icon" };

/** `maxWidth` in pixels. */
export async function imageToSixel(bytes: Uint8Array, name: string, maxWidth: number): Promise<string> {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  const blob = new Blob([bytes as BlobPart], { type: MIME[ext] ?? `image/${ext}` });
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode().catch(() => {
      throw new Error(`${name}: not a picture the browser can read`);
    });
    // An SVG without a size has none: give it a usable one.
    const natural = { width: image.naturalWidth || 512, height: image.naturalHeight || 512 };
    const { width, height } = fitImage(natural.width, natural.height, maxWidth, 800);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("no canvas to draw on");
    context.drawImage(image, 0, 0, width, height);
    return encodeSixel(context.getImageData(0, 0, width, height).data, width, height);
  } finally {
    URL.revokeObjectURL(url);
  }
}
