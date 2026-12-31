import {
  type BufferGeometry,
  Color,
  DataTexture,
  FloatType,
  Matrix4,
  MeshLambertMaterial,
  NearestFilter,
  type Object3D,
  Quaternion,
  RGBAFormat,
  Vector3,
} from "three";
import { withAir } from "../land/air";
import { Instances } from "./instances";
import { type Figure, FIGURES, type Level, type PeopleKit, type Skeleton } from "./peopleKit";
import { type BakedClip, type BakedPoses, JOINT_TEXELS } from "./poses";

// Draws any number of toy people, one draw call per model. The vertex shader poses each figure
// from the baked clips: it fades from one clip to the next, and a gesture of the arms (a blow, a
// flinch) can lie over the legs. What people hold is placed from the same poses on the CPU.

/** Color slots of a figure, in the kit's order. */
export const SLOTS = [
  "fixed",
  "skin",
  "hands",
  "hair",
  "top",
  "trim",
  "bottom",
  "shoes",
  "over",
  "overtrim",
  "hat",
  "hatband",
  "bag",
] as const;
export type Slot = (typeof SLOTS)[number];
export type Outfit = Partial<Record<Slot, string>>;

const PARS = (joints: number) => /* glsl */ `
uniform highp sampler2D poses;
uniform highp sampler2D outfits;
uniform float upperBody[${joints}];
uniform int hips;
attribute vec4 skinIndex;
attribute vec4 skinWeight;
attribute float _slot;
// Row now and last row of the clip that plays, then of the one it fades from.
attribute vec4 clip;
// Share of the clip it fades from, row of colors, and how much the figure flashes.
attribute vec3 look;
// Row now, last row and share of the gesture.
attribute vec3 gesture;
varying float vFlash;
mat4 jointAt(int x, int y) {
  vec4 a = texelFetch(poses, ivec2(x, y), 0);
  vec4 b = texelFetch(poses, ivec2(x + 1, y), 0);
  vec4 c = texelFetch(poses, ivec2(x + 2, y), 0);
  return mat4(a.x, b.x, c.x, 0., a.y, b.y, c.y, 0., a.z, b.z, c.z, 0., a.w, b.w, c.w, 1.);
}
mat4 jointAtMoment(int joint, float row, float last) {
  float low = floor(row);
  float part = row - low;
  int x = joint * ${JOINT_TEXELS};
  return jointAt(x, int(low)) * (1. - part) + jointAt(x, int(min(low + 1., last))) * part;
}
mat4 posed() {
  mat4 pose = mat4(0.);
  mat4 hipsNow = gesture.z > 0. ? jointAtMoment(hips, clip.x, clip.y) : mat4(1.);
  for (int k = 0; k < 4; k++) {
    if (skinWeight[k] <= 0.) continue;
    int joint = int(skinIndex[k]);
    mat4 at = jointAtMoment(joint, clip.x, clip.y);
    if (look.x > 0.) at = at * (1. - look.x) + jointAtMoment(joint, clip.z, clip.w) * look.x;
    if (gesture.z > 0. && upperBody[joint] > .5) {
      at = at * (1. - gesture.z) + hipsNow * jointAtMoment(joint, gesture.x, gesture.y) * gesture.z;
    }
    pose += skinWeight[k] * at;
  }
  return pose;
}`;

const POSE = /* glsl */ `
mat4 toy = posed();
vFlash = look.z;
vec3 objectNormal = mat3(toy) * normal;`;

const COLOR = /* glsl */ `
#include <color_vertex>
vec4 outfit = texelFetch(outfits, ivec2(int(_slot + .5), int(look.y + .5)), 0);
if (outfit.a > .5) vColor.rgb = outfit.rgb;`;

/** Everybody's colors: a row per person, a texel per slot; alpha 0 keeps the model's own. */
class OutfitTable {
  readonly uniform: { value: DataTexture };
  private rows = 256;
  private readonly free: number[] = [];
  private used = 0;
  private readonly color = new Color();

  constructor() {
    this.uniform = { value: this.texture(new Float32Array(SLOTS.length * this.rows * 4)) };
  }

  private texture(data: Float32Array<ArrayBuffer>) {
    const texture = new DataTexture(data, SLOTS.length, this.rows, RGBAFormat, FloatType);
    texture.minFilter = NearestFilter;
    texture.magFilter = NearestFilter;
    texture.needsUpdate = true;
    return texture;
  }

  take(outfit: Outfit): number {
    const row = this.free.pop() ?? this.used++;
    if (row >= this.rows) {
      const before = this.uniform.value;
      this.rows *= 2;
      const data = new Float32Array(SLOTS.length * this.rows * 4);
      data.set(before.image.data as Float32Array);
      before.dispose();
      this.uniform.value = this.texture(data);
    }
    const texture = this.uniform.value;
    const data = texture.image.data as Float32Array;
    SLOTS.forEach((slot, index) => {
      const at = (row * SLOTS.length + index) * 4;
      const wanted = outfit[slot];
      data[at + 3] = wanted ? 1 : 0;
      if (wanted) this.color.set(wanted).toArray(data, at);
    });
    texture.needsUpdate = true;
    return row;
  }

  give(row: number) {
    this.free.push(row);
  }

  dispose() {
    this.uniform.value.dispose();
  }
}

/** A clip at a moment: `phase` runs from 0 to 1 over its length. */
export type Moment = { clip: BakedClip; phase: number };

const rowOf = ({ clip, phase }: Moment) => clip.row + phase * (clip.frames - 1);
const lastRowOf = ({ clip }: Moment) => clip.row + clip.frames - 1;

/** How one figure stands in this frame. */
export type FigureFrame = {
  figure: Figure;
  level: Level;
  x: number;
  y: number;
  z: number;
  yaw: number;
  scale: number;
  now: Moment;
  before: Moment | null;
  /** How much is left of `before`, 1 to 0. */
  fade: number;
  gesture: Moment | null;
  gestureShare: number;
  outfit: number;
  /** 0 to 1: how white-red the figure flashes after a hit. */
  flash: number;
};

/** A thing in a hand or on a back, by the kit's name and the socket that holds it. */
export type Held = { item: string; socket: string; scale?: number };

const UP = new Vector3(0, 1, 0);

export class Crowd {
  readonly outfits = new OutfitTable();
  private readonly models = new Map<string, Instances>();
  private readonly held = new Map<string, Instances>();
  private readonly materials = new Map<Skeleton, MeshLambertMaterial>();
  private readonly itemMaterial: MeshLambertMaterial;
  private readonly root = new Matrix4();
  private readonly joint = new Matrix4();
  private readonly other = new Matrix4();
  private readonly turn = new Quaternion();
  private readonly place = new Vector3();
  private readonly size = new Vector3();

  constructor(
    private readonly kit: PeopleKit,
    private readonly parent: Object3D,
    /** Shapes from elsewhere that people hold, such as their loads. */
    private readonly extra: (item: string) => BufferGeometry | null,
  ) {
    this.itemMaterial = new MeshLambertMaterial({ vertexColors: true, map: kit.atlas });
  }

  private posed(skeleton: Skeleton) {
    let material = this.materials.get(skeleton);
    if (material) return material;
    const poses = this.kit.skeletons[skeleton].poses;
    const uniforms = {
      poses: { value: poses.texture },
      outfits: this.outfits.uniform,
      upperBody: { value: poses.upper },
      hips: { value: poses.hips },
    };
    material = new MeshLambertMaterial({ vertexColors: true, map: this.kit.atlas });
    material.onBeforeCompile = (shader) => {
      withAir(shader, { edge: 1.1 });
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", `#include <common>\n${PARS(poses.upper.length)}`)
        .replace("#include <beginnormal_vertex>", POSE)
        .replace("#include <begin_vertex>", "vec3 transformed = (toy * vec4(position, 1.)).xyz;")
        .replace("#include <color_vertex>", COLOR);
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying float vFlash;")
        .replace(
          "#include <emissivemap_fragment>",
          "#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(1., .32, .2) * vFlash;",
        );
    };
    this.materials.set(skeleton, material);
    return material;
  }

  clear() {
    for (const layer of [...this.models.values(), ...this.held.values()]) layer.clear();
  }

  /** Adds a figure to this frame, with what it holds. */
  add(frame: FigureFrame, held: readonly Held[]) {
    const { skeleton } = FIGURES[frame.figure];
    this.root.compose(
      this.place.set(frame.x, frame.y, frame.z),
      this.turn.setFromAxisAngle(UP, frame.yaw),
      this.size.setScalar(frame.scale),
    );
    const key = `${frame.figure}.${frame.level}`;
    let layer = this.models.get(key);
    if (!layer) {
      const levels = this.kit.figures.get(frame.figure);
      if (!levels) throw new Error(`toy-people has no ${frame.figure}`);
      layer = new Instances(this.parent, levels[frame.level], this.posed(skeleton), {
        values: { clip: 4, look: 3, gesture: 3 },
      });
      this.models.set(key, layer);
    }
    const index = layer.add(this.root);
    const from = frame.before ?? frame.now;
    layer.values.clip.setXYZW(
      index,
      rowOf(frame.now),
      lastRowOf(frame.now),
      rowOf(from),
      lastRowOf(from),
    );
    layer.values.look.setXYZ(index, frame.before ? frame.fade : 0, frame.outfit, frame.flash);
    if (frame.gesture) {
      layer.values.gesture.setXYZ(
        index,
        rowOf(frame.gesture),
        lastRowOf(frame.gesture),
        frame.gestureShare,
      );
    } else {
      layer.values.gesture.setXYZ(index, 0, 0, 0);
    }
    for (const thing of held) this.hold(frame, thing, this.kit.skeletons[skeleton]);
  }

  private hold(
    frame: FigureFrame,
    { item, socket, scale = 1 }: Held,
    kit: PeopleKit["skeletons"][Skeleton],
  ) {
    let layer = this.held.get(item);
    if (!layer) {
      const own = this.kit.items.get(item);
      const shape = own ?? this.extra(item);
      if (!shape) throw new Error(`nobody can hold a ${item}`);
      // Shapes without a place in the atlas are painted by their vertices alone.
      const material = own ? this.itemMaterial : this.plain();
      layer = new Instances(this.parent, shape, material);
      this.held.set(item, layer);
    }
    const grip = kit.sockets.get(socket);
    const joint = grip && kit.poses.joints.get(grip.joint);
    if (!grip || !joint) throw new Error(`toy-people has no socket ${socket}`);
    this.poseJoint(this.joint, kit.poses, joint.index, frame);
    this.joint.multiply(joint.rest).multiply(grip.offset);
    if (scale !== 1) this.joint.scale(this.size.setScalar(scale));
    layer.add(this.joint.premultiply(this.root));
  }

  private plainMaterial: MeshLambertMaterial | null = null;
  private plain() {
    this.plainMaterial ??= new MeshLambertMaterial({ vertexColors: true });
    return this.plainMaterial;
  }

  /** The same sum as in the vertex shader, for one joint. */
  private poseJoint(out: Matrix4, poses: BakedPoses, joint: number, frame: FigureFrame) {
    const { now, before, fade, gesture, gestureShare } = frame;
    sample(out, poses, joint, now);
    if (before && fade > 0) mix(out, sample(this.other, poses, joint, before), fade);
    if (gesture && gestureShare > 0 && poses.upper[joint] > 0.5) {
      const over = sample(new Matrix4(), poses, joint, gesture);
      mix(out, over.premultiply(sample(this.other, poses, poses.hips, now)), gestureShare);
    }
  }

  commit() {
    for (const layer of [...this.models.values(), ...this.held.values()]) layer.commit();
  }

  dispose() {
    for (const layer of [...this.models.values(), ...this.held.values()]) layer.dispose();
    for (const material of this.materials.values()) material.dispose();
    this.itemMaterial.dispose();
    this.plainMaterial?.dispose();
    this.outfits.dispose();
  }
}

/** Reads a joint's matrix from the baked data, between two frames. */
function sample(out: Matrix4, poses: BakedPoses, joint: number, moment: Moment) {
  const row = rowOf(moment);
  const low = Math.floor(row);
  const part = row - low;
  const from = (low * poses.width + joint * JOINT_TEXELS) * 4;
  const to = (Math.min(low + 1, lastRowOf(moment)) * poses.width + joint * JOINT_TEXELS) * 4;
  const value = (k: number) => poses.data[from + k] * (1 - part) + poses.data[to + k] * part;
  return out.set(
    value(0),
    value(1),
    value(2),
    value(3),
    value(4),
    value(5),
    value(6),
    value(7),
    value(8),
    value(9),
    value(10),
    value(11),
    0,
    0,
    0,
    1,
  );
}

function mix(out: Matrix4, other: Matrix4, share: number) {
  for (let k = 0; k < 16; k += 1)
    out.elements[k] = out.elements[k] * (1 - share) + other.elements[k] * share;
}
