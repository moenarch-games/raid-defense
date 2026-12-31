import { useTexture } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef } from "react";
import {
  InstancedBufferAttribute,
  type InstancedMesh,
  LinearFilter,
  Matrix4,
  ShaderMaterial,
  SRGBColorSpace,
  type Texture,
} from "three";
import type { TickCue } from "../simulationTypes";
import { EFFECT_CAPACITY, EFFECT_KEYS, EFFECTS, EffectPool, effectFile } from "./effectPool";
import { KitBoundary } from "./KitBoundary";
import { kitUrl } from "./kitUrl";

// Draws the particles of an EffectPool. Each effect is one InstancedMesh of camera-facing quads,
// so the layer costs at most one draw call per effect, however much happens. It ignores the
// pointer. Cues arrive once, when the simulation step that caused them ran live; a new render, a
// pause or a loaded game brings none.

const URLS = EFFECT_KEYS.map((key) => kitUrl("raid-effects", effectFile(key)));

const vertexShader = /* glsl */ `
  attribute vec2 look;
  uniform vec2 grid;
  varying vec2 vUv;
  varying float vOpacity;
  void main() {
    // Frames run from the top left of the atlas, row by row.
    float column = mod(look.x, grid.x);
    float row = floor(look.x / grid.x);
    vUv = vec2((column + uv.x) / grid.x, 1.0 - (row + 1.0 - uv.y) / grid.y);
    vOpacity = look.y;
    vec4 center = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    center.xy += position.xy * length(instanceMatrix[0].xyz);
    gl_Position = projectionMatrix * center;
    // Chips start inside a tree; let them count as a little nearer, so the tree does not hide them.
    vec4 nearer = projectionMatrix * (center + vec4(0.0, 0.0, 0.9, 0.0));
    gl_Position.z = (nearer.z / nearer.w) * gl_Position.w;
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D map;
  varying vec2 vUv;
  varying float vOpacity;
  void main() {
    vec4 color = texture2D(map, vUv);
    gl_FragColor = vec4(color.rgb, color.a * vOpacity);
    #include <colorspace_fragment>
  }
`;

/** Outside the component, so that the loader runs it once and does not upload again and again. */
function prepareArtwork(loaded: Texture[]) {
  for (const texture of loaded) {
    texture.colorSpace = SRGBColorSpace;
    // Smaller versions of the atlas would mix neighboring frames.
    texture.generateMipmaps = false;
    texture.minFilter = LinearFilter;
    texture.needsUpdate = true;
  }
}

type EffectsLayerProps = {
  subscribe: (listener: (cues: TickCue[]) => void) => () => void;
  /** World position of a point in grid units. */
  position: (point: { x: number; z: number }) => [number, number];
};

function Effects({ subscribe, position }: EffectsLayerProps) {
  const canvas = useThree((state) => state.gl.domElement);
  const clock = useThree((state) => state.clock);
  // Small screens and weaker devices get fewer particles.
  const pool = useMemo(
    () => new EffectPool(window.matchMedia("(pointer: coarse)").matches ? "subtle" : "standard"),
    [],
  );
  const textures = useTexture(URLS, prepareArtwork);
  const looks = useMemo(
    () => EFFECT_KEYS.map(() => new InstancedBufferAttribute(new Float32Array(EFFECT_CAPACITY * 2), 2)),
    [],
  );
  // Made once: this component renders with every tick, and new ones would be compiled again.
  const materials = useMemo(
    () =>
      EFFECTS.map(
        ({ atlas }, index) =>
          new ShaderMaterial({
            uniforms: {
              map: { value: textures[index] },
              grid: { value: [atlas.columns, atlas.rows] },
            },
            vertexShader,
            fragmentShader,
            transparent: true,
            depthWrite: false,
          }),
      ),
    [textures],
  );
  useEffect(
    () => () => {
      for (const material of materials) material.dispose();
    },
    [materials],
  );
  const meshes = useRef<(InstancedMesh | null)[]>([]);
  const place = useRef(position);
  place.current = position;

  useEffect(
    () =>
      subscribe((cues) => {
        for (const cue of cues) {
          pool.play(cue, place.current({ x: cue.x_milli / 1000, z: cue.z_milli / 1000 }), clock.elapsedTime);
        }
        // Evidence for tests and for looking into performance; nothing reads it back.
        canvas.dataset.effectsStarted = String(pool.started);
        canvas.dataset.effectsPeak = String(pool.peak);
      }),
    [canvas, clock, pool, subscribe],
  );

  useFrame(() => {
    const matrix = new Matrix4();
    EFFECT_KEYS.forEach((key, index) => {
      const mesh = meshes.current[index];
      if (!mesh) return;
      const views = pool.views(key, clock.elapsedTime);
      mesh.visible = views.length > 0;
      mesh.count = views.length;
      if (views.length === 0) return;
      views.forEach(({ position: at, scale, frame, opacity }, slot) => {
        mesh.setMatrixAt(slot, matrix.makeScale(scale, scale, scale).setPosition(...at));
        looks[index].setXY(slot, frame, opacity);
      });
      mesh.instanceMatrix.needsUpdate = true;
      looks[index].needsUpdate = true;
    });
  });

  return EFFECT_KEYS.map((key, index) => (
    <instancedMesh
      key={key}
      ref={(mesh) => {
        meshes.current[index] = mesh;
      }}
      args={[undefined, undefined, EFFECT_CAPACITY]}
      material={materials[index]}
      raycast={() => undefined}
      frustumCulled={false}
      renderOrder={1}
      visible={false}
    >
      <planeGeometry args={[1, 1]}>
        <primitive object={looks[index]} attach="attributes-look" />
      </planeGeometry>
    </instancedMesh>
  ));
}

/** Without the artwork (`bun run assets` was not run) the game simply shows no bursts. */
export function EffectsLayer(props: EffectsLayerProps) {
  return (
    <KitBoundary fallback={null}>
      <Suspense fallback={null}>
        <Effects {...props} />
      </Suspense>
    </KitBoundary>
  );
}
