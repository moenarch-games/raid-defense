import { DataTexture, LinearFilter, RGBAFormat, UnsignedByteType, Vector2, Vector4 } from "three";
import type { CellView } from "../../simulationTypes";
import type { Terrain } from "./terrain";

// The paint of the ground. A small picture with one point per cell says what the ground is used
// for: a path, trodden earth under a building, the floor of a forest. The shader reads it with
// frayed edges, so that paths wind and nobody sees a square; the grass reads the same picture and
// does not grow where people walk. A second picture holds the color of land that is not secured.

/** What a cell shows, each from 0 to 1. */
export type CellPaint = {
  path: number;
  earth: number;
  forest: number;
  /** Color over the cell, and how strong it is: land that is unknown, only seen, or lost. */
  veil: readonly [number, number, number, number];
};

const NOTHING: CellPaint = { path: 0, earth: 0, forest: 0, veil: [0, 0, 0, 0] };
/** Cells beyond the map that the pictures hold as well, for the ways that lead out of it. */
const MARGIN = 10;

export class GroundPaint {
  readonly uniforms = {
    usage: { value: null as DataTexture | null },
    veil: { value: null as DataTexture | null },
    /** World position of the first point of the pictures, and one over their size. */
    paintAt: { value: new Vector4() },
    /** How clearly the lines between the cells show: more while a building is being placed. */
    lines: { value: 0 },
    /** The cell under the pointer in world metres, and how bright it is. */
    pointed: { value: new Vector4(0, 0, 0, 0) },
    home: { value: new Vector2() },
  };
  private width = 0;
  private height = 0;

  paint(terrain: Terrain, at: (cell: CellView) => CellPaint | null) {
    const { bounds } = terrain;
    const width = Math.round(bounds.right - bounds.left) + MARGIN * 2;
    const height = Math.round(bounds.bottom - bounds.top) + MARGIN * 2;
    if (width !== this.width || height !== this.height) {
      this.dispose();
      this.width = width;
      this.height = height;
      this.uniforms.usage.value = picture(width, height);
      this.uniforms.veil.value = picture(width, height);
      this.uniforms.paintAt.value.set(bounds.left - MARGIN, bounds.top - MARGIN, 1 / width, 1 / height);
    }
    const usage = this.uniforms.usage.value!;
    const veil = this.uniforms.veil.value!;
    const [uses, veils] = [usage.image.data as Uint8Array, veil.image.data as Uint8Array];
    for (let row = 0; row < height; row += 1) {
      for (let column = 0; column < width; column += 1) {
        const cell = { x: column - MARGIN, z: row - MARGIN };
        const { path, earth, forest, veil: over } = at(cell) ?? NOTHING;
        const place = (row * width + column) * 4;
        uses.set([path * 255, earth * 255, forest * 255, 255], place);
        veils.set(over.map((part) => part * 255), place);
      }
    }
    usage.needsUpdate = true;
    veil.needsUpdate = true;
  }

  dispose() {
    this.uniforms.usage.value?.dispose();
    this.uniforms.veil.value?.dispose();
    this.width = 0;
  }
}

function picture(width: number, height: number) {
  const texture = new DataTexture(new Uint8Array(width * height * 4), width, height, RGBAFormat, UnsignedByteType);
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  return texture;
}

/**
 * `groundPaint` gives the color of the ground at a place, before any light, and in its alpha how
 * well grass grows there. The caller has declared the noise and `rich` (air.ts). All colors are linear.
 */
export const GROUND_PAINT = /* glsl */ `
uniform sampler2D usage;
uniform sampler2D veil;
uniform vec4 paintAt;
vec4 groundPaint(vec2 place, float height) {
  vec4 broad = textureLod(noise, place * 0.013, 0.0);
  vec4 near = textureLod(noise, place * 0.061 + 0.37, 0.0);
  vec4 fine = near.abgr;
  if (rich > 0.5) fine = GROUND_FINE(place * 0.29);
  // Meadow: from cool and deep to dry and golden, in patches as large as a house.
  float dry = smoothstep(0.32, 0.8, broad.g * 0.6 + near.r * 0.5);
  vec3 grass = mix(vec3(0.098, 0.168, 0.040), vec3(0.212, 0.240, 0.062), dry);
  grass = mix(grass, vec3(0.050, 0.138, 0.036), smoothstep(0.5, 0.9, near.g) * 0.6);
  grass *= 0.90 + 0.20 * fine.b + 0.10 * (fine.a - 0.5);
  // The pictures, read a little beside the place, so that no edge is straight.
  vec2 frayed = place + (near.ba - 0.5) * 0.55 + (fine.rg - 0.5) * 0.22;
  vec2 at = (frayed - paintAt.xy) * paintAt.zw;
  vec4 use = textureLod(usage, at, 0.0);
  float path = smoothstep(0.36, 0.62, use.r + (fine.g - 0.5) * 0.34);
  float earth = smoothstep(0.30, 0.86, use.g + (fine.b - 0.5) * 0.3);
  float wood = smoothstep(0.2, 0.75, use.b + (near.a - 0.5) * 0.4);
  vec3 trodden = mix(vec3(0.300, 0.212, 0.118), vec3(0.392, 0.292, 0.172), fine.r * 0.7 + broad.b * 0.4);
  trodden *= 0.88 + 0.26 * fine.a;
  vec3 soil = mix(vec3(0.155, 0.112, 0.060), vec3(0.235, 0.172, 0.092), fine.g);
  vec3 floor_ = mix(vec3(0.070, 0.086, 0.030), vec3(0.150, 0.120, 0.050), fine.b);
  vec3 color = mix(grass, floor_, wood * 0.72);
  color = mix(color, soil, earth * 0.85);
  // Grass at the rim of a path is worn and darker.
  float rim = smoothstep(0.16, 0.42, use.r) * (1.0 - path);
  color *= 1.0 - rim * 0.22;
  color = mix(color, trodden, path);
  float grows = (1.0 - path) * (1.0 - earth) * (1.0 - wood * 0.35) * (1.0 - rim * 0.5);
  // Beyond the map: a sandy shore, wet stones under water, and heath on the heights.
  float shore = 1.0 - smoothstep(-0.34, -0.10, height + (fine.g - 0.5) * 0.12);
  vec3 sand = mix(vec3(0.42, 0.35, 0.21), vec3(0.52, 0.45, 0.29), fine.a);
  color = mix(color, sand, shore * smoothstep(-1.1, -0.45, height));
  color = mix(color, vec3(0.05, 0.11, 0.10), 1.0 - smoothstep(-1.0, -0.42, height));
  color = mix(color, mix(vec3(0.115, 0.150, 0.062), vec3(0.205, 0.190, 0.105), near.b), smoothstep(3.0, 8.0, height) * 0.7);
  grows *= 1.0 - shore;
  vec4 over = textureLod(veil, at, 0.0);
  color = mix(color, over.rgb * (0.7 + 0.6 * fine.b), over.a);
  return vec4(color, grows * (1.0 - over.a * 0.6));
}`;
