import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Mesh,
  MeshLambertMaterial,
  ShaderMaterial,
} from "three";
import { AIR_FRAGMENT, AIR_VERTEX, air, noiseTexture, withAir } from "./air";
import { GROUND_PAINT, type GroundPaint } from "./groundPaint";
import { hash, landHeight, noise, type Terrain, WATER } from "./terrain";

// The land as meshes: the ground with its hills, the lake, and the mountains behind everything.

/** How far the ground goes on beyond the map. Fog and mountains take over there. */
const REACH = 74;

/** Lines of the ground's net: one a metre near the map, ever fewer further out. */
function lines(from: number, to: number) {
  const inner: number[] = [];
  for (let at = from - 4; at <= to + 4; at += 1) inner.push(at);
  const outer = (start: number, sign: number) => {
    const list: number[] = [];
    for (let step = 1.1, at = start; Math.abs(at - start) < REACH; step *= 1.09) {
      at += sign * step;
      list.push(at);
    }
    return list;
  };
  return [...outer(from - 4, -1).reverse(), ...inner, ...outer(to + 4, 1)];
}

function groundShape(terrain: Terrain) {
  const { bounds } = terrain;
  const xs = lines(bounds.left, bounds.right);
  const zs = lines(bounds.top, bounds.bottom);
  const points = new Float32Array(xs.length * zs.length * 3);
  zs.forEach((z, row) =>
    xs.forEach((x, column) => points.set([x, landHeight(terrain, x, z), z], (row * xs.length + column) * 3)),
  );
  const faces: number[] = [];
  for (let row = 0; row + 1 < zs.length; row += 1) {
    for (let column = 0; column + 1 < xs.length; column += 1) {
      const a = row * xs.length + column;
      const [b, c, d] = [a + 1, a + xs.length, a + xs.length + 1];
      faces.push(a, c, b, b, c, d);
    }
  }
  const shape = new BufferGeometry();
  shape.setAttribute("position", new BufferAttribute(points, 3));
  shape.setIndex(faces);
  shape.computeVertexNormals();
  return shape;
}

export function groundMesh(terrain: Terrain, paint: GroundPaint) {
  const material = new MeshLambertMaterial();
  material.onBeforeCompile = (shader) => {
    withAir(shader, { edge: 0 });
    Object.assign(shader.uniforms, paint.uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "void main() {",
        `#define GROUND_FINE(at) texture2D(noise, at)
        ${GROUND_PAINT}
        uniform float lines;
        uniform vec4 pointed;
        void main() {`,
      )
      .replace(
        "#include <color_fragment>",
        `vec4 painted = groundPaint(vWorld.xz, vWorld.y);
        diffuseColor.rgb = painted.rgb;
        // The lines between the cells, thin at every distance, only where people can build.
        vec2 thick = fwidth(vWorld.xz);
        vec2 line = 1.0 - smoothstep(vec2(0.006), vec2(0.006) + thick * 1.2, abs(fract(vWorld.xz) - 0.5));
        float grid = max(line.x, line.y) * lines * step(abs(vWorld.y), 0.001);
        // Nobody can build on land that is not the player's.
        grid *= 1.0 - textureLod(veil, (vWorld.xz - paintAt.xy) * paintAt.zw, 0.0).a;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.86, 0.60), grid * 0.36);
        vec2 cell = abs(vWorld.xz - pointed.xy);
        float here = 1.0 - smoothstep(0.44, 0.5, max(cell.x, cell.y));
        diffuseColor.rgb += vec3(0.26, 0.24, 0.12) * here * pointed.w;`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
        if (rich > 0.5) {
          vec4 rough = texture2D(noise, vWorld.xz * 0.23);
          vec4 grain = texture2D(noise, vWorld.xz * 0.71);
          vec3 bumpy = vec3(rough.g - 0.5, 0.0, rough.b - 0.5) * 0.26 + vec3(grain.b - 0.5, 0.0, grain.a - 0.5) * 0.22;
          normal = normalize(normal + (viewMatrix * vec4(bumpy, 0.0)).xyz);
        }`,
      );
  };
  const mesh = new Mesh(groundShape(terrain), material);
  mesh.receiveShadow = true;
  mesh.raycast = () => undefined;
  return mesh;
}

/** The lake: clear at the shore, deep in the middle, with ripples that catch the sun. */
export function lakeMesh(terrain: Terrain, sky: { horizon: { value: Color }; zenith: { value: Color } }) {
  const { x, z, radius } = terrain.lake;
  const steps = 40;
  const size = radius * 1.7;
  const points: number[] = [];
  const depths: number[] = [];
  const faces: number[] = [];
  for (let row = 0; row <= steps; row += 1) {
    for (let column = 0; column <= steps; column += 1) {
      const [px, pz] = [x - size + (column / steps) * size * 2, z - size + (row / steps) * size * 2];
      points.push(px, WATER, pz);
      depths.push(WATER - landHeight(terrain, px, pz));
    }
  }
  const wide = steps + 1;
  for (let row = 0; row < steps; row += 1) {
    for (let column = 0; column < steps; column += 1) {
      const a = row * wide + column;
      // Nothing where all four corners are dry land.
      if (Math.max(depths[a], depths[a + 1], depths[a + wide], depths[a + wide + 1]) < -0.12) continue;
      faces.push(a, a + wide, a + 1, a + 1, a + wide, a + wide + 1);
    }
  }
  const shape = new BufferGeometry();
  shape.setAttribute("position", new BufferAttribute(new Float32Array(points), 3));
  shape.setAttribute("depth", new BufferAttribute(new Float32Array(depths), 1));
  shape.setIndex(faces);
  noiseTexture();
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { ...air, horizon: sky.horizon, zenith: sky.zenith },
    vertexShader: /* glsl */ `
      ${AIR_VERTEX}
      attribute float depth;
      varying float vDepth;
      void main() {
        vDepth = depth;
        vWorld = position;
        gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${AIR_FRAGMENT}
      uniform vec3 horizon;
      uniform vec3 zenith;
      uniform vec3 sun;
      varying float vDepth;
      void main() {
        vec2 a = texture2D(noise, vWorld.xz * 0.052 + vec2(wind * 0.0065, wind * 0.0042)).gb;
        vec2 b = texture2D(noise, vWorld.zx * 0.117 - vec2(wind * 0.0105, wind * 0.0031)).ba;
        vec2 wave = (a + b - 1.0);
        vec3 normal = normalize(vec3(wave.x * 0.2, 1.0, wave.y * 0.2));
        vec3 eye = normalize(cameraPosition - vWorld);
        float gleam = pow(1.0 - max(dot(eye, normal), 0.0), 3.0);
        vec3 shallow = horizon * vec3(0.20, 0.52, 0.47);
        vec3 deep = horizon * vec3(0.030, 0.165, 0.215);
        float d = clamp(vDepth, 0.0, 1.2);
        vec3 color = mix(shallow, deep, smoothstep(0.02, 0.85, d));
        color = mix(color, mix(horizon, zenith, clamp(reflect(-eye, normal).y, 0.0, 1.0)), 0.12 + 0.7 * gleam);
        float spark = pow(max(dot(normalize(sun + eye), normal), 0.0), 260.0);
        color += horizon * spark * 1.6;
        // Foam where a ripple runs up the shore.
        float run = sin(vDepth * 34.0 - wind * 1.1 + a.x * 7.0) * 0.5 + 0.5;
        float foam = smoothstep(0.75, 0.95, run) * (1.0 - smoothstep(0.02, 0.2, d)) + (1.0 - smoothstep(0.0, 0.035, d)) * 0.7;
        color = mix(color, horizon, clamp(foam, 0.0, 1.0) * 0.55);
        gl_FragColor = vec4(color * cloudShade(), smoothstep(-0.02, 0.04, vDepth) * mix(0.62, 0.96, smoothstep(0.0, 0.6, d)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new Mesh(shape, material);
  mesh.raycast = () => undefined;
  return mesh;
}

/** Mountains all round, so far away that only their shape and their snow count. */
export function mountainMesh(terrain: Terrain, haze: { value: Color }) {
  const middle = { x: (terrain.bounds.left + terrain.bounds.right) / 2, z: (terrain.bounds.top + terrain.bounds.bottom) / 2 };
  const [around, up] = [240, 14];
  const points: number[] = [];
  const colors: number[] = [];
  const faces: number[] = [];
  const [rock, snow, wood, color] = [new Color("#5f7391"), new Color("#eef3fb"), new Color("#44664f"), new Color()];
  for (let row = 0; row <= up; row += 1) {
    const t = row / up;
    for (let column = 0; column <= around; column += 1) {
      const turn = ((column % around) / around) * Math.PI * 2;
      const [dx, dz] = [Math.cos(turn), Math.sin(turn)];
      const ridge = (scale: number, question: number) => 1 - Math.abs(noise(dx * scale + 40, dz * scale + 40, question) * 2 - 1);
      const height = 9 + 34 * (ridge(2.6, 11) * 0.55 + ridge(7, 12) * 0.3 + ridge(17, 13) * 0.15) ** 1.7;
      const jag = (noise(dx * 21 + t * 9, dz * 21 + t * 5, 14) - 0.5) * 9 * t * (1 - t) * 4;
      const far = 96 + t * 42 + jag;
      const y = height * t ** 1.15 + (noise(dx * 30, dz * 30 + t * 8, 15) - 0.5) * 5 * t;
      points.push(middle.x + dx * far, y - 2, middle.z + dz * far);
      const white = Math.min(1, Math.max(0, (y - 25 + (noise(dx * 40, dz * 40 + t * 11, 16) - 0.5) * 16) / 3));
      color.copy(wood).lerp(rock, Math.min(1, y / 13)).lerp(snow, white);
      color.multiplyScalar(0.9 + 0.2 * hash(column, row, 17));
      colors.push(color.r, color.g, color.b);
    }
  }
  const wide = around + 1;
  for (let row = 0; row < up; row += 1) {
    for (let column = 0; column < around; column += 1) {
      const a = row * wide + column;
      faces.push(a, a + 1, a + wide, a + 1, a + wide + 1, a + wide);
    }
  }
  const indexed = new BufferGeometry();
  indexed.setAttribute("position", new BufferAttribute(new Float32Array(points), 3));
  indexed.setAttribute("color", new BufferAttribute(new Float32Array(colors), 3));
  indexed.setIndex(faces);
  // Every face has its own light, like cut stone.
  const shape = indexed.toNonIndexed();
  indexed.dispose();
  shape.computeVertexNormals();
  const material = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide, fog: false });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.haze = haze;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying float vHigh;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvHigh = position.y;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vHigh;\nuniform vec3 haze;")
      .replace(
        "#include <opaque_fragment>",
        "outgoingLight = mix(outgoingLight, haze, mix(0.98, 0.5, smoothstep(0.0, 34.0, vHigh)));\n#include <opaque_fragment>",
      );
  };
  const mesh = new Mesh(shape, material);
  mesh.raycast = () => undefined;
  return mesh;
}

/** The sky over everything: haze at the horizon, a glow around the sun, stars at night. */
export function skyMesh(sky: { horizon: { value: Color }; zenith: { value: Color }; glow: { value: Color }; stars: { value: number } }) {
  const shape = new BufferGeometry();
  // One triangle that covers the screen, drawn first.
  shape.setAttribute("position", new BufferAttribute(new Float32Array([-1, -1, 1, 3, -1, 1, -1, 3, 1]), 3));
  const material = new ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: { ...sky, sun: air.sun },
    vertexShader: /* glsl */ `
      varying vec3 vRay;
      void main() {
        vec4 far = inverse(projectionMatrix) * vec4(position.xy, 1.0, 1.0);
        vRay = transpose(mat3(viewMatrix)) * (far.xyz / far.w);
        gl_Position = vec4(position.xy, 1.0, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 horizon;
      uniform vec3 zenith;
      uniform vec3 glow;
      uniform vec3 sun;
      uniform float stars;
      varying vec3 vRay;
      void main() {
        vec3 ray = normalize(vRay);
        vec3 color = mix(horizon, zenith, pow(clamp(ray.y * 1.5, 0.0, 1.0), 0.6));
        float near = max(dot(ray, sun), 0.0);
        color += glow * (pow(near, 6.0) * 0.35 + smoothstep(0.9985, 0.9992, near) * 2.0);
        vec3 grid = floor(ray * 130.0);
        float chance = fract(sin(dot(grid, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
        float dot_ = 1.0 - smoothstep(0.1, 0.42, length(fract(ray * 130.0) - 0.5));
        color += vec3(0.9, 0.95, 1.0) * stars * step(0.988, chance) * dot_ * clamp(ray.y * 3.0, 0.0, 1.0);
        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new Mesh(shape, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  mesh.raycast = () => undefined;
  return mesh;
}
