import {
  type BufferGeometry,
  DoubleSide,
  InstancedMesh,
  Matrix4,
  MeshLambertMaterial,
  Quaternion,
  Vector3,
} from "three";
import { withAir } from "./air";
import { GROUND_PAINT, type GroundPaint } from "./groundPaint";
import { hash, landHeight, noise, outside, type Terrain } from "./terrain";

// Grass over the whole clearing, one draw call. Each tuft takes the color of the ground it stands
// on from the same paint, and shrinks to nothing on paths and under buildings, so building a road
// moves no tuft. The tufts lie in the buffer in no order: a weak device simply draws fewer.

const TUFTS_PER_METRE = 11;
/** How far the meadow goes on beyond the map, thinner and thinner. */
const BEYOND = 7;
const UP = new Vector3(0, 1, 0);

export class Grass {
  readonly mesh: InstancedMesh;
  private readonly total: number;
  private readonly material = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });

  constructor(shape: BufferGeometry, terrain: Terrain, paint: GroundPaint) {
    this.material.onBeforeCompile = (shader) => {
      withAir(shader, { sway: true, edge: 0 });
      Object.assign(shader.uniforms, paint.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace(
          "void main() {",
          `#define GROUND_FINE(at) textureLod(noise, at, 1.0)
          ${GROUND_PAINT}
          void main() {
          vec3 root = instanceMatrix[3].xyz;
          vec4 meadow = groundPaint(root.xz, root.y);`,
        )
        // Lit like the ground, whichever way a blade leans.
        .replace("#include <beginnormal_vertex>", "vec3 objectNormal = vec3(0.0, 1.0, 0.0);")
        .replace("#include <begin_vertex>", "vec3 transformed = position * smoothstep(0.42, 0.8, meadow.a);")
        .replace("#include <color_vertex>", "vColor = vec4(meadow.rgb * mix(0.62, 1.5, smoothstep(0.25, 1.0, color.r)), 1.0);");
      // Both sides of a blade look up.
      shader.fragmentShader = shader.fragmentShader.replace("#include <normal_fragment_begin>", "vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;");
    };
    const { bounds } = terrain;
    const spots: [number, number, number][] = [];
    const step = 1 / Math.sqrt(TUFTS_PER_METRE);
    for (let row = 0; bounds.top - BEYOND + row * step < bounds.bottom + BEYOND; row += 1) {
      for (let column = 0; bounds.left - BEYOND + column * step < bounds.right + BEYOND; column += 1) {
        const x = bounds.left - BEYOND + (column + hash(column, row, 21)) * step;
        const z = bounds.top - BEYOND + (row + hash(column, row, 22)) * step;
        const away = outside(terrain, x, z);
        // Denser in some places than in others, and thinning out into the wood.
        const share = 0.45 + 0.75 * noise(x * 0.35, z * 0.35, 23) - Math.max(0, away) * 0.12;
        if (away < BEYOND && hash(column, row, 24) < share) spots.push([x, z, hash(column, row, 25)]);
      }
    }
    spots.sort((a, b) => a[2] - b[2]);
    this.total = spots.length;
    this.mesh = new InstancedMesh(shape, this.material, spots.length);
    const matrix = new Matrix4();
    const [place, turn, size] = [new Vector3(), new Quaternion(), new Vector3()];
    spots.forEach(([x, z, chance], index) => {
      const scale = 1.15 + 0.95 * noise(x * 0.6, z * 0.6, 26);
      matrix.compose(
        place.set(x, landHeight(terrain, x, z) - 0.004, z),
        turn.setFromAxisAngle(UP, chance * 5000),
        size.set(scale, scale * (0.8 + 0.5 * ((chance * 77) % 1)), scale),
      );
      this.mesh.setMatrixAt(index, matrix);
    });
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.raycast = () => undefined;
  }

  /** Draws this share of the tufts, 0 to 1. */
  set share(share: number) {
    this.mesh.count = Math.round(this.total * share);
    this.mesh.visible = this.mesh.count > 0;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.dispose();
    this.material.dispose();
  }
}
