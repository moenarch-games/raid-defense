import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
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
import { Instances } from "./instances";

// The buildings and everything else that is not alive: asset-tooling's pinned `raid-settlement`
// kit. All pieces share one untextured material; their color lies in the vertices, and its alpha
// says how much a spot glows (1 is not at all), so that windows and fires light up at night.

type Point = [number, number, number];

/** What the kit says of a piece. All points are in the piece's own frame. */
export type PieceFacts = {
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

/** A piece's points with the packing of its file undone, so one matrix places it. */
function unpacked(mesh: Mesh): BufferGeometry {
  const source = mesh.geometry;
  const geometry = new BufferGeometry();
  geometry.setIndex(source.index);
  for (const [name, size] of [
    ["position", 3],
    ["normal", 3],
    ["color", 4],
  ] as const) {
    const packed = source.getAttribute(name);
    const values = new Float32Array(packed.count * size);
    const point = new Vector3();
    for (let index = 0; index < packed.count; index += 1) {
      if (name === "color") {
        for (let part = 0; part < 4; part += 1) {
          values[index * 4 + part] = part < packed.itemSize ? packed.getComponent(index, part) : 1;
        }
        continue;
      }
      point.fromBufferAttribute(packed, index);
      if (name === "position") point.applyMatrix4(mesh.matrixWorld);
      else point.normalize();
      point.toArray(values, index * 3);
    }
    geometry.setAttribute(name, new Float32BufferAttribute(values, size));
  }
  return geometry;
}

const RELEASE = "raid-settlement";

async function load(): Promise<PieceKit> {
  const [file, facts] = await Promise.all([
    new GLTFLoader()
      .setMeshoptDecoder(MeshoptDecoder)
      .loadAsync(kitUrl(RELEASE, "raid-settlement.pieces.glb")),
    fetch(kitUrl(RELEASE, "raid-settlement.descriptor.json")).then(async (response) => {
      if (!response.ok) throw new Error(`raid-settlement: HTTP ${response.status}`);
      return ((await response.json()) as { pieces: Record<string, PieceFacts> }).pieces;
    }),
  ]);
  file.scene.updateMatrixWorld(true);
  const shapes = new Map<string, BufferGeometry>();
  file.scene.traverse((node: Object3D) => {
    if ((node as Mesh).isMesh) shapes.set(node.name, unpacked(node as Mesh));
  });
  return {
    has: (name) => shapes.has(name),
    facts: (name) => facts[name] ?? {},
    shape(name) {
      const shape = shapes.get(name);
      if (!shape) throw new Error(`raid-settlement has no piece ${name}`);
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

/** How much the lamps show: 0 by day, 1 at night. Shared by everything that glows. */
export const lampLight = { value: 0 };

function pieceMaterial() {
  const material = new MeshLambertMaterial({ vertexColors: true });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.lampLight = lampLight;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 tint;\nvarying float vGlow;")
      .replace(
        "#include <color_vertex>",
        // `tint` colors a copy; its fourth value is its lamp: up to 1 it burns at night, 2 always.
        `#include <color_vertex>
        vGlow = (1.0 - color.a) * tint.a;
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
        totalEmissiveRadiance += vColor.rgb * (min(vGlow, 1.0) * lampLight + max(vGlow - 1.0, 0.0));`,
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
  private readonly material = pieceMaterial();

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
      kind = new Instances(this.parent, this.kit.shape(piece), this.material, {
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
  }
}
