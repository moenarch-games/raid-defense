import {
  Color,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  type Material,
  RGBAFormat,
  RepeatWrapping,
  UnsignedByteType,
  Vector3,
} from "three";

// What every surface of the world shares: the wind, the shadows of the clouds, the haze over the
// distance and the light the sky throws around edges. Materials take it in with `withAir`, so the
// ground, the trees, the houses and the people stand in the same weather.

/** How far a repeat of the noise reaches, in cells of its finest channel. */
const NOISE_PIXELS = 256;

function tiling(size: number, seed: number) {
  const value = (x: number, y: number) => {
    let h = Math.imul(((x % size) + size) % size, 374761393) ^ Math.imul(((y % size) + size) % size, 668265263) ^ Math.imul(seed, 2246822519);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 0xffffffff;
  };
  const ease = (t: number) => t * t * (3 - 2 * t);
  return (u: number, v: number) => {
    const [x, y] = [u * size, v * size];
    const [i, k] = [Math.floor(x), Math.floor(y)];
    const [a, b] = [ease(x - i), ease(y - k)];
    return (value(i, k) * (1 - a) + value(i + 1, k) * a) * (1 - b) + (value(i, k + 1) * (1 - a) + value(i + 1, k + 1) * a) * b;
  };
}

/** Four kinds of smooth noise that repeat without a seam: broad, middling, fine, and grain. */
function drawNoise() {
  const channels = [
    [tiling(4, 1), tiling(8, 2), tiling(16, 3)],
    [tiling(8, 4), tiling(16, 5), tiling(32, 6)],
    [tiling(24, 7), tiling(48, 8), tiling(96, 9)],
    [tiling(64, 10), tiling(128, 11), tiling(128, 12)],
  ];
  const data = new Uint8Array(NOISE_PIXELS * NOISE_PIXELS * 4);
  for (let y = 0; y < NOISE_PIXELS; y += 1) {
    for (let x = 0; x < NOISE_PIXELS; x += 1) {
      const [u, v] = [x / NOISE_PIXELS, y / NOISE_PIXELS];
      channels.forEach(([low, middle, high], channel) => {
        const sum = low(u, v) * 0.55 + middle(u, v) * 0.3 + high(u, v) * 0.15;
        // Spread over the whole range: sums of noise crowd around the middle.
        data[(y * NOISE_PIXELS + x) * 4 + channel] = Math.max(0, Math.min(255, ((sum - 0.5) * 1.7 + 0.5) * 255));
      });
    }
  }
  const texture = new DataTexture(data, NOISE_PIXELS, NOISE_PIXELS, RGBAFormat, UnsignedByteType);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

/** Shared by all materials; `Daylight` moves them with the time of the day. */
export const air = {
  /** Seconds of wind. It stands still for players who want less motion. */
  wind: { value: 0 },
  /** How much the lamps show: 0 by day, 1 at night. */
  lampLight: { value: 0 },
  /** How much light a cloud takes away. */
  clouds: { value: 0.2 },
  /** How far colors fade into the blue of the night. */
  dusk: { value: 0 },
  /** The light around edges, from the sky. */
  rim: { value: new Color("#cfe2ff") },
  noise: { value: null as DataTexture | null },
  /** 1 with everything, 0 for a weak device: no clouds, no light around edges, a plainer ground. */
  rich: { value: 1 },
  /** Where the sun or the moon stands. */
  sun: { value: new Vector3(-0.5, 0.7, 0.45).normalize() },
};

/** The noise is drawn when the first material asks for it, and once. */
export function noiseTexture() {
  air.noise.value ??= drawNoise();
  return air.noise.value;
}

type Shader = Parameters<Material["onBeforeCompile"]>[0];

export const AIR_VERTEX = /* glsl */ `
varying vec3 vWorld;
uniform float wind;
uniform float rich;
uniform sampler2D noise;
/** How the wind bends what stands at a place, in metres along x and z. */
vec2 gust(vec2 place) {
  float swell = textureLod(noise, place * 0.021 - vec2(wind * 0.018, wind * 0.011), 0.0).g - 0.42;
  float shiver = sin(wind * 2.6 + place.x * 1.7 + place.y * 1.3) * 0.18;
  return vec2(0.86, 0.5) * (swell * 1.5 + shiver * (0.4 + swell));
}`;

export const AIR_FRAGMENT = /* glsl */ `
varying vec3 vWorld;
uniform float wind;
uniform float rich;
uniform float clouds;
uniform float dusk;
uniform vec3 rim;
uniform sampler2D noise;
float cloudShade() {
  if (rich < 0.5) return 1.0;
  float cover = texture2D(noise, vWorld.xz * 0.0085 + vec2(wind * 0.0035, wind * 0.0021)).r;
  return 1.0 - clouds * smoothstep(0.5, 0.78, cover);
}
/** By night the eye sees shapes more than colors. */
vec3 byNight(vec3 color) {
  return mix(color, dot(color, vec3(0.3, 0.55, 0.15)) * vec3(0.62, 0.8, 1.28), dusk);
}`;

/**
 * Puts a Lambert material into the common air. `sway` bends its copies in the wind by the vertex
 * value called `still` (1 not at all); `edge` is how strongly the sky lights its edges.
 */
export function withAir(shader: Shader, { sway = false, edge = 0.35 } = {}) {
  noiseTexture();
  Object.assign(shader.uniforms, { wind: air.wind, rich: air.rich, clouds: air.clouds, dusk: air.dusk, rim: air.rim, noise: air.noise });
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", `#include <common>\n${AIR_VERTEX}`)
    .replace(
      "#include <project_vertex>",
      `vec4 inWorld = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        inWorld = instanceMatrix * inWorld;
      #endif
      ${
        sway
          ? `vec4 rootInWorld = instanceMatrix[3];
      float hold = 1.0 - color.a;
      vec2 bend = gust(rootInWorld.xz) * hold * 0.17;
      bend += vec2(sin(wind * 5.0 + dot(position, vec3(19.0, 7.0, 23.0))), cos(wind * 4.3 + dot(position, vec3(11.0, 17.0, 5.0)))) * 0.008 * hold;
      inWorld.xz += bend * length(instanceMatrix[1].xyz);`
          : ""
      }
      vWorld = (modelMatrix * inWorld).xyz;
      vec4 mvPosition = viewMatrix * vec4(vWorld, 1.0);
      gl_Position = projectionMatrix * mvPosition;`,
    );
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", `#include <common>\n${AIR_FRAGMENT}`)
    .replace(
      "#include <opaque_fragment>",
      `outgoingLight = byNight(outgoingLight - totalEmissiveRadiance) * cloudShade() + totalEmissiveRadiance;
      if (rich > 0.5) outgoingLight += rim * diffuseColor.rgb * pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 3.0) * ${edge.toFixed(2)} * (0.4 + 0.6 * clamp(normal.y + 0.4, 0.0, 1.0));
      #include <opaque_fragment>`,
    );
}
