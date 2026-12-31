// How richly the world is drawn. A game starts with everything and steps down when frames take
// too long; a computer without a graphics card starts at the bottom, because there every triangle
// costs the time the simulation needs.

export const QUALITIES = [
  { pixels: 1.6, detail: 1, shadows: 4096 },
  { pixels: 1.2, detail: 0.6, shadows: 2048 },
  { pixels: 0.85, detail: 0, shadows: 1024 },
  { pixels: 0.65, detail: 0, shadows: 1024 },
] as const;

const NAMES = ["high", "medium", "low", "lowest"];

/** Drivers that calculate the picture on the processor. */
const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render/i;

function drawsInSoftware() {
  const gl = document.createElement("canvas").getContext("webgl2");
  if (!gl) return false;
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  return SOFTWARE.test(name);
}

/** `?quality=high|medium|low|lowest` in the address keeps one level, to compare them or to take pictures. */
export function fixedQuality(): number | null {
  const wanted = NAMES.indexOf(new URLSearchParams(window.location.search).get("quality") ?? "");
  return wanted < 0 ? null : wanted;
}

export function firstQuality(): number {
  return fixedQuality() ?? (drawsInSoftware() ? QUALITIES.length - 1 : 0);
}
