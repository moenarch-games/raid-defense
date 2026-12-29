import {
  type AnimationClip,
  BufferGeometry,
  Float32BufferAttribute,
  Matrix4,
  type Mesh,
  type MeshStandardMaterial,
  type Object3D,
  Quaternion,
  type Texture,
  Vector3,
  type WebGLRenderer,
} from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
import { kitUrl } from "../kitUrl";
import { type BakedPoses, bakePoses, skinOf, withArms } from "./poses";

// Settlers and raiders: asset-tooling's pinned `toy-people` kit. The settlers and the raiders'
// ranks are people of the kit; who is who follows from the entity (see `cast`).

export type Skeleton = "adult" | "broad";
export type Level = "lod1" | "lod2";
const LEVELS: readonly Level[] = ["lod1", "lod2"];

/** The people of the kit that the game shows, with their skeleton and how large the kit made them. */
export const FIGURES = {
  "settler-man": { skeleton: "broad", size: 1 },
  "settler-woman": { skeleton: "adult", size: 1 },
  "farm-man": { skeleton: "adult", size: 1 },
  "farm-woman": { skeleton: "adult", size: 1 },
  "farm-hand": { skeleton: "broad", size: 1 },
  "raider-bandit": { skeleton: "adult", size: 1 },
  "raider-torch": { skeleton: "adult", size: 1 },
  "raider-archer": { skeleton: "adult", size: 1 },
  "raider-shield": { skeleton: "adult", size: 1 },
  "raider-brute": { skeleton: "broad", size: 1.12 },
  "raider-chief": { skeleton: "broad", size: 1.25 },
} as const satisfies Record<string, { skeleton: Skeleton; size: number }>;
export type Figure = keyof typeof FIGURES;

/** Clips the game plays, by the kit's names, and the ones put together from two of them. */
const CLIPS = [
  "Idle",
  "Idle_Shift",
  "Idle_Look",
  "Idle_Hips",
  "Talk",
  "Cheer",
  "Walk",
  "Walk_Brisk",
  "Jog",
  "Run",
  "Flee",
  "Carry",
  "Carry_Walk",
  "Hammer",
  "Hammer_Bench",
  "Chop",
  "Pick_Low",
  "Read_Map",
  "Guard",
  "March",
  "Attack_Heavy",
  "Hack",
  "Death",
  "Death_Forward",
] as const;
const MIXED = {
  Run_Carry: ["Run", "Carry"],
  Jog_Carry: ["Jog", "Carry"],
  Run_Shield: ["Run", "Shield_Up"],
  Jog_Guard: ["Jog", "Guard"],
} as const;
const GESTURES = ["Attack", "Attack_Side", "Hit"] as const;
export type ClipName = (typeof CLIPS)[number] | keyof typeof MIXED;
export type GestureName = (typeof GESTURES)[number];

export type ClipFacts = {
  seconds: number;
  loop: boolean;
  /** Ground speed of the feet, in metres a second at full size. */
  speed: number;
  /** When a foot stands, as shares of the clip. Between them the figure is in the air. */
  stands: [number, number][];
};

type CatalogueClip = {
  name: string;
  seconds: number;
  loop: boolean;
  travel?: { metresPerSecond: number };
  contacts?: Record<string, [number, number][]>;
};

export type Socket = { joint: string; offset: Matrix4 };

export type SkeletonKit = {
  poses: BakedPoses;
  facts: ReadonlyMap<string, ClipFacts>;
  sockets: ReadonlyMap<string, Socket>;
};

export type PeopleKit = {
  skeletons: Record<Skeleton, SkeletonKit>;
  figures: ReadonlyMap<Figure, Record<Level, BufferGeometry>>;
  /** What people hold, by the kit's names, about its grip. */
  items: ReadonlyMap<string, BufferGeometry>;
  atlas: Texture;
  dispose(): void;
};

/** Hands every file the same decoded atlas; without it each would transcode its own copy. */
class SharedAtlas extends KTX2Loader {
  private texture: Promise<Texture> | null = null;

  override load(
    url: string,
    onLoad: (texture: never) => void,
    _onProgress?: (event: ProgressEvent) => void,
    onError?: (error: unknown) => void,
  ) {
    this.texture ??= new Promise<Texture>((resolve, reject) => {
      super.load(url, resolve, undefined, reject);
    });
    this.texture
      .then((shared) => onLoad(shared as never))
      .catch((error: unknown) => onError?.(error));
  }
}

/** A geometry with its points in metres; the files pack them into small numbers. */
function inMetres(source: BufferGeometry, matrix: Matrix4, names: readonly string[]) {
  const packed = source.getAttribute("position");
  const points = new Float32Array(packed.count * 3);
  const point = new Vector3();
  for (let index = 0; index < packed.count; index += 1) {
    point
      .fromBufferAttribute(packed, index)
      .applyMatrix4(matrix)
      .toArray(points, index * 3);
  }
  const geometry = new BufferGeometry();
  geometry.setIndex(source.index);
  geometry.setAttribute("position", new Float32BufferAttribute(points, 3));
  for (const name of names) geometry.setAttribute(name, source.getAttribute(name));
  return geometry;
}

function figureGeometry(figure: Object3D) {
  const skinned = skinOf(figure);
  figure.updateMatrixWorld(true);
  const unpack = new Matrix4()
    .copy(skinned.matrixWorld)
    .invert()
    .multiply(skinned.skeleton.bones[0].matrixWorld)
    .multiply(skinned.skeleton.boneInverses[0]);
  return inMetres(skinned.geometry, unpack, [
    "normal",
    "uv",
    "color",
    "skinIndex",
    "skinWeight",
    "_slot",
  ]);
}

/** The moments when a foot stands, joined and sorted, from 0 to 1. */
export function standing(contacts: CatalogueClip["contacts"], seconds: number): [number, number][] {
  const spans = Object.values(contacts ?? {})
    .flat()
    .map(([from, to]): [number, number] => [from / seconds, Math.min(1, to / seconds)])
    .sort((a, b) => a[0] - b[0]);
  const joined: [number, number][] = [];
  for (const [from, to] of spans) {
    const last = joined.at(-1);
    if (last && from <= last[1]) last[1] = Math.max(last[1], to);
    else joined.push([from, to]);
  }
  return joined;
}

const ONE = new Vector3(1, 1, 1);

const RELEASE = "toy-people";
const file = (name: string) => kitUrl(RELEASE, `toy-people.${name}`);

async function readJson<T>(name: string): Promise<T> {
  const response = await fetch(file(name));
  if (!response.ok) throw new Error(`toy-people.${name}: HTTP ${response.status}`);
  return (await response.json()) as T;
}

async function loadSkeleton(
  skeleton: Skeleton,
  figure: Object3D,
  loader: GLTFLoader,
): Promise<SkeletonKit> {
  const [families, catalogue, sockets] = await Promise.all([
    Promise.all(
      ["everyday", "work", "raid"].map((family) =>
        loader.loadAsync(file(`clips.${skeleton}.${family}.glb`)),
      ),
    ),
    readJson<{ clips: CatalogueClip[] }>(`clips.${skeleton}.everyday.animation-catalogue.json`),
    readJson<{
      sockets: {
        id: string;
        joint: string;
        translation: [number, number, number];
        rotation: [number, number, number, number];
      }[];
    }>(`clips.${skeleton}.everyday.humanoid-sockets.json`),
  ]);
  const animations = new Map(
    families.flatMap((family) => family.animations).map((clip) => [clip.name, clip]),
  );
  const clip = (name: string): AnimationClip => {
    const found = animations.get(name);
    if (!found) throw new Error(`toy-people has no clip ${name}`);
    return found;
  };
  const mixed = Object.entries(MIXED).map(([name, [legs, arms]]) =>
    withArms(name, clip(legs), clip(arms), figure),
  );
  const poses = await bakePoses(figure, [...CLIPS.map(clip), ...mixed], GESTURES.map(clip));
  const facts = new Map<string, ClipFacts>();
  for (const entry of catalogue.clips) {
    facts.set(entry.name, {
      seconds: entry.seconds,
      loop: entry.loop,
      speed: entry.travel?.metresPerSecond ?? 0,
      stands: standing(entry.contacts, entry.seconds),
    });
  }
  for (const [name, [legs]] of Object.entries(MIXED)) facts.set(name, facts.get(legs)!);
  return {
    poses,
    facts,
    sockets: new Map(
      sockets.sockets.map(({ id, joint, translation, rotation }) => [
        id,
        {
          joint,
          offset: new Matrix4().compose(
            new Vector3(...translation),
            new Quaternion(...rotation),
            ONE,
          ),
        },
      ]),
    ),
  };
}

/** Loads the people for one battlefield; the atlas' format depends on its renderer. */
export async function loadPeopleKit(gl: WebGLRenderer): Promise<PeopleKit> {
  const atlasLoader = new SharedAtlas().detectSupport(gl);
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).setKTX2Loader(atlasLoader);
  try {
    const names = Object.keys(FIGURES) as Figure[];
    const [scenes, props] = await Promise.all([
      Promise.all(
        names.map((name) =>
          Promise.all(
            LEVELS.map(
              async (level) => (await loader.loadAsync(file(`person.${name}.${level}.glb`))).scene,
            ),
          ),
        ),
      ),
      loader.loadAsync(file("props.lod2.glb")),
    ]);
    const figures = new Map(
      names.map((name, index) => [
        name,
        { lod1: figureGeometry(scenes[index][0]), lod2: figureGeometry(scenes[index][1]) },
      ]),
    );
    const of = (skeleton: Skeleton) =>
      scenes[names.findIndex((name) => FIGURES[name].skeleton === skeleton)][0];
    const [adult, broad] = await Promise.all([
      loadSkeleton("adult", of("adult"), loader),
      loadSkeleton("broad", of("broad"), loader),
    ]);
    props.scene.updateMatrixWorld(true);
    const items = new Map<string, BufferGeometry>();
    props.scene.traverse((node) => {
      const mesh = node as Mesh;
      if (mesh.isMesh)
        items.set(node.name, inMetres(mesh.geometry, mesh.matrixWorld, ["normal", "uv", "color"]));
    });
    const material = skinOf(scenes[0][0]).material as MeshStandardMaterial;
    const atlas = material.map;
    if (!atlas) throw new Error("toy-people has no atlas");
    return {
      skeletons: { adult, broad },
      figures,
      items,
      atlas,
      dispose() {
        atlas.dispose();
        for (const kit of [adult, broad]) kit.poses.texture.dispose();
        for (const levels of figures.values()) for (const level of LEVELS) levels[level].dispose();
        for (const item of items.values()) item.dispose();
      },
    };
  } finally {
    atlasLoader.dispose();
  }
}
