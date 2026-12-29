import {
  AnimationClip,
  AnimationMixer,
  DataTexture,
  FloatType,
  Matrix4,
  NearestFilter,
  type Object3D,
  RGBAFormat,
  type SkinnedMesh,
} from "three";

// The movements of the toy people, baked into a texture of joint matrices that the vertex shader
// reads (after asset-tooling's src/browser/toy-crowd.ts). A figure is then only an instance that
// names a clip and a moment, however many joints it has.

const FRAMES_PER_SECOND = 15;
/** Texels a joint takes: the three upper rows of its matrix. */
export const JOINT_TEXELS = 3;
/** What an arm movement moves; the rest of the body goes on with what it was doing. */
const UPPER_ROOT = "spine_01";
const HIPS = "pelvis";

/** Where a clip lies in the baked texture. */
export type BakedClip = { row: number; frames: number };

export type BakedPoses = {
  texture: DataTexture;
  data: Float32Array;
  width: number;
  clips: ReadonlyMap<string, BakedClip>;
  /** Movements of the upper body alone, told from the hips. */
  gestures: ReadonlyMap<string, BakedClip>;
  joints: ReadonlyMap<string, { index: number; rest: Matrix4 }>;
  /** Per joint 1 where it belongs to the upper body. */
  upper: Float32Array;
  hips: number;
};

export function skinOf(figure: Object3D): SkinnedMesh {
  let skinned: SkinnedMesh | null = null;
  figure.traverse((node) => {
    if ((node as SkinnedMesh).isSkinnedMesh) skinned = node as SkinnedMesh;
  });
  if (!skinned) throw new Error("toy-people: the figure has no skin");
  return skinned;
}

/** `legs` with the arms and the back of `arms` as they are at its start: a run with a load, say. */
export function withArms(name: string, legs: AnimationClip, arms: AnimationClip, figure: Object3D) {
  const upper = new Set<string>();
  figure.getObjectByName(UPPER_ROOT)?.traverse((node) => upper.add(node.name));
  const isUpper = (track: string) => upper.has(track.slice(0, track.lastIndexOf(".")));
  const held = arms.tracks
    .filter((track) => isUpper(track.name))
    .map((track) => {
      const still = track.clone();
      const size = track.getValueSize();
      still.times = new Float32Array([0, legs.duration]);
      const first = track.values.slice(0, size);
      still.values = new Float32Array([...first, ...first]);
      return still;
    });
  return new AnimationClip(name, legs.duration, [
    ...legs.tracks.filter((track) => !isUpper(track.name)),
    ...held,
  ]);
}

/** Lets the page breathe between clips: baking all of them takes a phone a moment. */
const breathe = () => new Promise<void>((resolve) => setTimeout(resolve));

/** Bakes clips for the skeleton of `figure`, a person as it was loaded. */
export async function bakePoses(
  figure: Object3D,
  clips: readonly AnimationClip[],
  gestures: readonly AnimationClip[],
): Promise<BakedPoses> {
  const skinned = skinOf(figure);
  const { bones } = skinned.skeleton;
  const width = bones.length * JOINT_TEXELS;
  const table = [clips, gestures].map(() => new Map<string, BakedClip>());
  let rows = 0;
  [clips, gestures].forEach((list, kind) => {
    for (const clip of list) {
      const frames = Math.max(2, Math.round(clip.duration * FRAMES_PER_SECOND) + 1);
      table[kind].set(clip.name, { row: rows, frames });
      rows += frames;
    }
  });
  const data = new Float32Array(width * rows * 4);
  const mixer = new AnimationMixer(figure);
  const matrix = new Matrix4();
  const toMesh = new Matrix4();
  const fromHips = new Matrix4();
  figure.updateMatrixWorld(true);
  toMesh.copy(skinned.matrixWorld).invert();
  const rest = bones.map((bone) => new Matrix4().multiplyMatrices(toMesh, bone.matrixWorld));
  const undo = rest.map((bone) => bone.clone().invert());
  const hips = bones.findIndex((bone) => bone.name === HIPS);
  let started = performance.now();
  for (const [kind, list] of [clips, gestures].entries()) {
    for (const clip of list) {
      const { row, frames } = table[kind].get(clip.name)!;
      const action = mixer.clipAction(clip).play();
      for (let frame = 0; frame < frames; frame += 1) {
        action.time = Math.min((clip.duration * frame) / (frames - 1), clip.duration - 1e-4);
        mixer.update(0);
        figure.updateMatrixWorld(true);
        // A gesture is told from the hips, so that it fits whatever the hips do.
        if (kind === 1) {
          fromHips.multiplyMatrices(toMesh, bones[hips].matrixWorld).multiply(undo[hips]).invert();
        }
        bones.forEach((bone, joint) => {
          matrix.multiplyMatrices(toMesh, bone.matrixWorld).multiply(undo[joint]);
          if (kind === 1) matrix.premultiply(fromHips);
          const e = matrix.elements;
          for (let k = 0; k < JOINT_TEXELS; k += 1) {
            const at = ((row + frame) * width + joint * JOINT_TEXELS + k) * 4;
            data[at] = e[k];
            data[at + 1] = e[k + 4];
            data[at + 2] = e[k + 8];
            data[at + 3] = e[k + 12];
          }
        });
      }
      action.stop();
      if (performance.now() - started > 12) {
        await breathe();
        started = performance.now();
      }
    }
  }
  mixer.uncacheRoot(figure);
  const texture = new DataTexture(data, width, rows, RGBAFormat, FloatType);
  texture.minFilter = NearestFilter;
  texture.magFilter = NearestFilter;
  texture.needsUpdate = true;
  const upper = new Float32Array(bones.length);
  figure.getObjectByName(UPPER_ROOT)?.traverse((node) => {
    const joint = bones.findIndex((bone) => bone.name === node.name);
    if (joint >= 0) upper[joint] = 1;
  });
  return {
    texture,
    data,
    width,
    clips: table[0],
    gestures: table[1],
    joints: new Map(bones.map((bone, index) => [bone.name, { index, rest: rest[index] }] as const)),
    upper,
    hips,
  };
}
