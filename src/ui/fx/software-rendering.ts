/**
 * Whether the page is drawn by the CPU (SwiftShader, llvmpipe: a VM without a
 * GPU). There, a full-screen animation behind the blurred panels repaints and
 * re-blurs the whole screen every frame and pins a core at 100 %.
 */
let cached: boolean | undefined;

export function isSoftwareRendering(): boolean {
  if (cached !== undefined) return cached;
  cached = false;
  if (typeof document === "undefined") return cached;
  try {
    const gl = document.createElement("canvas").getContext("webgl");
    const info = gl?.getExtension("WEBGL_debug_renderer_info");
    const renderer = gl && info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "";
    cached = /swiftshader|llvmpipe|software/i.test(renderer);
  } catch {
    /* no WebGL: leave animations as they are */
  }
  return cached;
}
