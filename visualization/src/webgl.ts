let supported: boolean | null = null;

/** Whether this browser can draw the 3D battlefield. Asked once per page load. */
export function hasWebGL2() {
  if (supported === null) {
    const context = document.createElement("canvas").getContext("webgl2");
    supported = context !== null;
    context?.getExtension("WEBGL_lose_context")?.loseContext();
  }
  return supported;
}
