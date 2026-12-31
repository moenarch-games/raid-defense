import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Matrix4,
  type Mesh,
  MeshLambertMaterial,
  type Object3D,
  Quaternion,
  Vector3,
} from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { kitUrl } from "../kitUrl";
import { air, withAir } from "../land/air";
import { Instances } from "./instances";

// The buildings, the trees and everything else that is not a person: the kits `raid-settlement` and
// `raid-nature`. Pieces have no textures; their color lies in the vertices. Its alpha says how much
// a spot of a building glows at night, and how far the wind moves a point of what grows (1 is not
// at all).

type Point = [number, number, number];

/** What the kit says of a piece. All points are in the piece's own frame. */
export type PieceFacts = {
  /** It grows, and the wind bends it. */
  sways?: boolean;
  /** How far above the ground a bar over the piece goes. */
  bars?: number;
  /** Where what aims stands on a tower, and where that tilts. */
  head?: Point;
  tilt?: Point;
  muzzle?: Point;
  arm?: Point;
  bolt?: Point;
  /** Where the crew of a siege engine stands. */
  crew?: Point[];
  /** Places for stock, filled in this order. */
  slots?: Point[];
  blade?: Point;
  bed?: Point;
  travel?: number;
  wheel?: Point;
  hinges?: Point[];
  flag?: Point;
  smoke?: Point;
  /** Lanterns, which have a halo at night. */
  lamps?: Point[];
  fire?: Point;
  fires?: Point[];
  /** Where a string is tied to an arm of a bow, and where a catapult holds its stone. */
  tip?: Point;
  cup?: Point;
};

export type PieceKit = {
  shape(name: string): BufferGeometry;
  facts(name: string): PieceFacts;
  has(name: string): boolean;
};

/** A piece's points with the packing of its file undone, so one matrix places it; light and color stay small. */
function unpacked(mesh: Mesh): BufferGeometry {
  const source = mesh.geometry;
  const geometry = new BufferGeometry();
  geometry.setIndex(source.index);
  const [position, normal, color] = ["position", "normal", "color"].map((name) => source.getAttribute(name));
  const points = new Float32Array(position.count * 3);
  const normals = new Int8Array(position.count * 4);
  const colors = new Uint16Array(position.count * 4);
  const point = new Vector3();
  for (let index = 0; index < position.count; index += 1) {
    point.fromBufferAttribute(position, index).applyMatrix4(mesh.matrixWorld).toArray(points, index * 3);
    point.fromBufferAttribute(normal, index).normalize().multiplyScalar(127).round().toArray(normals, index * 4);
    for (let part = 0; part < 4; part += 1) {
      colors[index * 4 + part] = Math.round(65535 * (part < color.itemSize ? color.getComponent(index, part) : 1));
    }
  }
  geometry.setAttribute("position", new BufferAttribute(points, 3));
  geometry.setAttribute("normal", new BufferAttribute(normals, 4, true));
  geometry.setAttribute("color", new BufferAttribute(colors, 4, true));
  return geometry;
}

const KITS = ["raid-settlement", "raid-nature"];

async function load(): Promise<PieceKit> {
  const shapes = new Map<string, BufferGeometry>();
  const facts: Record<string, PieceFacts> = {};
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  await Promise.all(
    KITS.map(async (name) => {
      const [file, described] = await Promise.all([
        loader.loadAsync(kitUrl(name, `${name}.pieces.glb`)),
        fetch(kitUrl(name, `${name}.descriptor.json`)).then(async (response) => {
          if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
          return ((await response.json()) as { pieces: Record<string, PieceFacts> }).pieces;
        }),
      ]);
      file.scene.updateMatrixWorld(true);
      file.scene.traverse((node: Object3D) => {
        if ((node as Mesh).isMesh) shapes.set(node.name, unpacked(node as Mesh));
      });
      Object.assign(facts, described);
    }),
  );
  return {
    has: (name) => shapes.has(name),
    facts: (name) => facts[name] ?? {},
    shape(name) {
      const shape = shapes.get(name);
      if (!shape) throw new Error(`no kit has a piece ${name}`);
      return shape;
    },
  };
}

let kit: Promise<PieceKit> | null = null;

/**
 * Loads the kit once per page. A failure is kept as well: React asks again on every try, and only
 * the same failed promise lets it give up and show the plain blocks.
 */
export function loadPieceKit(): Promise<PieceKit> {
  kit ??= load();
  return kit;
}

function pieceMaterial(sways: boolean) {
  const material = new MeshLambertMaterial({ vertexColors: true });
  // three tells shaders apart by the text of the function, which is the same for both kinds.
  material.customProgramCacheKey = () => `piece ${sways}`;
  material.onBeforeCompile = (shader) => {
    withAir(shader, { sway: sways, edge: sways ? 0.55 : 0.4 });
    shader.uniforms.lampLight = air.lampLight;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 tint;\nvarying float vGlow;")
      .replace(
        "#include <color_vertex>",
        // `tint` colors a copy; its fourth value is its lamp: up to 1 it burns at night, 2 always.
        `#include <color_vertex>
        vGlow = ${sways ? "0.0" : "(1.0 - color.a) * tint.a"};
        vColor = vec4(color.rgb * tint.rgb, 1.0);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform float lampLight;\nvarying float vGlow;",
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += vColor.rgb * (min(vGlow, 1.0) * lampLight * 1.5 + max(vGlow - 1.0, 0.0) * 1.3);`,
      );
  };
  return material;
}

/** A copy of a piece: where it is, its color and its lamp. */
export type Placed = {
  piece: string;
  x: number;
  y?: number;
  z: number;
  /** Radians about the vertical, then about the piece's own side-to-side axis. */
  yaw?: number;
  pitch?: number;
  scale?: number;
  tint?: number;
  lamp?: number;
};

const UP = new Vector3(0, 1, 0);
const SIDE = new Vector3(1, 0, 0);

/** Draws copies of any pieces, one draw call per kind. */
export class PieceLayer {
  private readonly kinds = new Map<string, Instances>();
  private readonly matrix = new Matrix4();
  private readonly turn = new Quaternion();
  private readonly tilt = new Quaternion();
  private readonly place = new Vector3();
  private readonly size = new Vector3();
  private readonly color = new Color();
  private readonly material = pieceMaterial(false);
  private readonly swaying = pieceMaterial(true);

  constructor(
    private readonly kit: PieceKit,
    private readonly parent: Object3D,
    private readonly shadows: boolean,
  ) {}

  clear() {
    for (const kind of this.kinds.values()) kind.clear();
  }

  add({ piece, x, y = 0, z, yaw = 0, pitch = 0, scale = 1, tint = 0xffffff, lamp = 1 }: Placed) {
    this.turn.setFromAxisAngle(UP, yaw);
    if (pitch !== 0) this.turn.multiply(this.tilt.setFromAxisAngle(SIDE, pitch));
    this.stamp(
      piece,
      this.matrix.compose(this.place.set(x, y, z), this.turn, this.size.setScalar(scale)),
      tint,
      lamp,
    );
  }

  /** Adds a copy with any matrix, for parts that turn with other parts. */
  stamp(piece: string, matrix: Matrix4, tint = 0xffffff, lamp = 1) {
    let kind = this.kinds.get(piece);
    if (!kind) {
      kind = new Instances(this.parent, this.kit.shape(piece), this.kit.facts(piece).sways ? this.swaying : this.material, {
        values: { tint: 4 },
        castShadow: this.shadows,
        receiveShadow: true,
      });
      this.kinds.set(piece, kind);
    }
    const index = kind.add(matrix);
    this.color.set(tint);
    kind.values.tint.setXYZW(index, this.color.r, this.color.g, this.color.b, lamp);
  }

  commit() {
    for (const kind of this.kinds.values()) kind.commit();
  }

  dispose() {
    for (const kind of this.kinds.values()) kind.dispose();
    this.material.dispose();
    this.swaying.dispose();
  }
}
