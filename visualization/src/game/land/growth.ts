import type { CellView, EntityView, SnapshotView } from "../../simulationTypes";
import { regionAt } from "../viewModel";
import type { Placed } from "../world/pieceKit";
import { besideWay, hash, inLake, landHeight, noise, outside, type Terrain } from "./terrain";

// Everything that grows: the trees people fell, the flowers between the buildings and the wild wood
// around the map. What stands where follows from the cell alone and, for a forest, from how much
// wood is left in it; it never comes from the simulation's random numbers and never changes them.

type Kind = { near: string; far: string };
const FIRS = ["fir-1", "fir-2", "fir-3"];
const OAKS = ["oak-1", "oak-2", "oak-1", "birch-1"];
const GOLD = "oak-gold";

/** Firs grow with firs and oaks with oaks, with a golden tree here and there. */
function species(x: number, z: number, question: number): Kind {
  const chance = hash(x, z, question);
  if (hash(x, z, question + 1) < 0.045) return { near: GOLD, far: GOLD };
  const firs = noise(x * 0.17, z * 0.17, 31) * 0.8 + chance * 0.2 > 0.47;
  const list = firs ? FIRS : OAKS;
  return { near: list[Math.floor(hash(x, z, question + 2) * list.length)], far: firs ? "fir-far" : "oak-far" };
}

/** Leaves differ a little from tree to tree. */
function foliageTint(x: number, z: number, question: number) {
  const warm = hash(x, z, question) - 0.5;
  const light = 0.86 + 0.24 * hash(x, z, question + 1);
  const part = (value: number) => Math.max(0, Math.min(255, Math.round(255 * value)));
  return (part(light * (1 + warm * 0.2)) << 16) | (part(light) << 8) | part(light * (1 - warm * 0.3));
}

// ---- forests that people fell

/** Trees of a full forest. */
export const GROVE_TREES = 5;
const SPOTS: readonly [number, number][] = [
  [0.02, -0.04],
  [0.27, 0.22],
  [-0.27, 0.2],
  [0.23, -0.29],
  [-0.24, -0.27],
];

/** Trees that still stand: some as soon as there is any wood, all only when none is missing. */
export function standingTrees(stored: number, capacity: number) {
  if (stored <= 0 || capacity <= 0) return 0;
  return Math.max(1, Math.min(GROVE_TREES, Math.ceil((stored / capacity) * GROVE_TREES - 0.25)));
}

/** The trees of a forest cell, with a stump, and later a sapling, for each that was felled. */
export function grove(forest: Pick<EntityView, "cell" | "stored_wood" | "wood_capacity">): Placed[] {
  const { x, z } = forest.cell;
  const standing = standingTrees(forest.stored_wood, forest.wood_capacity);
  const first = Math.floor(hash(x, z, 41) * GROVE_TREES);
  const placed: Placed[] = [];
  for (let index = 0; index < GROVE_TREES; index += 1) {
    const [sx, sz] = SPOTS[(index + first) % GROVE_TREES];
    const at = { x: sx + (hash(x, z, 50 + index) - 0.5) * 0.1, z: sz + (hash(x, z, 60 + index) - 0.5) * 0.1 };
    const yaw = hash(x, z, 70 + index) * 6.28;
    const size = 0.66 + 0.24 * hash(x, z, 80 + index);
    if (index < standing) {
      const { near } = species(x * 5 + index, z * 5, 90);
      placed.push({ piece: near, ...at, yaw, scale: size, tint: foliageTint(x + index, z, 91) });
      continue;
    }
    placed.push({ piece: index % 2 ? "stump-1" : "stump-2", ...at, yaw, scale: 0.9 + size * 0.3 });
    if (forest.stored_wood > 0 && index % 2 === 0) {
      placed.push({ piece: hash(x, z, 31) > 0.5 ? "sapling-1" : "sapling-2", x: at.x + 0.12, z: at.z + 0.08, yaw, scale: 0.8 });
    }
  }
  placed.push({ piece: "fern", x: -0.02, z: 0.33, yaw: hash(x, z, 42) * 6, scale: 1 });
  if (hash(x, z, 43) < 0.6) placed.push({ piece: "fern", x: 0.36, z: -0.05, yaw: hash(x, z, 44) * 6, scale: 0.8 });
  if (hash(x, z, 45) < 0.35) placed.push({ piece: "mushrooms", x: -0.38, z: -0.02, yaw: 1, scale: 1 });
  if (standing < 3) placed.push({ piece: "fallen-log", x: 0.05, z: 0.12, yaw: hash(x, z, 46) * 3, scale: 1 });
  return placed;
}

/** The boulders of a rock cell; which one stands there never changes. */
export function boulder({ x, z }: CellView): Placed {
  const yaw = hash(x, z, 47) * 6.28;
  return { piece: `rock-${1 + Math.floor(hash(x, z, 48) * 3)}`, x: 0, z: 0, yaw, scale: 1.02 + 0.2 * hash(x, z, 49) };
}

// ---- the meadow

/** Flowers and pebbles on cells that nobody uses. */
export function meadow(snapshot: SnapshotView, used: ReadonlySet<string>, center: (cell: CellView) => [number, number], terrain: Terrain): Placed[] {
  const placed: Placed[] = [];
  for (let z = 0; z < snapshot.grid_height; z += 1) {
    for (let x = 0; x < snapshot.grid_width; x += 1) {
      if (used.has(`${x}:${z}`)) continue;
      const [cx, cz] = center({ x, z });
      if (outside(terrain, cx, cz) > 0 || regionAt(snapshot, { x, z })?.status === "unknown") continue;
      const bloom = noise(x * 0.3, z * 0.3, 51);
      const kind = 1 + Math.floor(noise(x * 0.16 + 9, z * 0.16, 52) * 2.99);
      for (let index = 0; index < 3; index += 1) {
        const chance = hash(x, z, 53 + index);
        const at = {
          x: cx + (hash(x, z, 56 + index) - 0.5) * 0.9,
          z: cz + (hash(x, z, 59 + index) - 0.5) * 0.9,
          yaw: chance * 40,
        };
        if (chance < (bloom - 0.42) * 0.95) placed.push({ piece: `flowers-${kind}`, ...at, scale: 0.75 + chance });
        else if (index === 0 && chance > 0.94) placed.push({ piece: "pebbles", ...at, scale: 0.8 });
        else if (index === 1 && chance > 0.95) placed.push({ piece: "bush-2", ...at, scale: 0.65 });
      }
    }
  }
  return placed;
}

// ---- the wild wood

/** How far the wood goes on beyond the map, and from where its trees are the plain ones. */
const DEPTH = 24;
const FAR = 7;

/**
 * The wood around the clearing and over land that nobody has explored. It leaves a way to every
 * gate that raiders come from, and room for the lake. `detail` below 1 thins it out.
 */
export function wildWood(snapshot: SnapshotView, center: (cell: CellView) => [number, number], terrain: Terrain, detail: number): Placed[] {
  const placed: Placed[] = [];
  const { grid_width: width, grid_height: height } = snapshot;
  const depth = detail > 0 ? DEPTH : DEPTH / 2;
  for (let z = -depth; z < height + depth; z += 1) {
    for (let x = -depth; x < width + depth; x += 1) {
      const [cx, cz] = center({ x, z });
      const away = outside(terrain, cx, cz);
      const inside = away < 0;
      if (inside && regionAt(snapshot, { x, z })?.status !== "unknown") continue;
      const at = { x: cx + (hash(x, z, 1) - 0.5) * 0.8, z: cz + (hash(x, z, 2) - 0.5) * 0.8 };
      const y = landHeight(terrain, at.x, at.z);
      const water = inLake(terrain, at.x, at.z);
      const chance = hash(x, z, 3);
      if (water > 0.04) {
        if (water < 0.42 && y > -0.62 && chance < 0.6) placed.push({ piece: "reeds", ...at, y: Math.max(y, -0.38), yaw: chance * 9, scale: 0.9 + chance * 0.5 });
        continue;
      }
      if (!inside && besideWay(terrain, at.x, at.z) < 1.35 + Math.max(0, away) * 0.03) continue;
      if (y < 0.03 && !inside && water > 0) continue;
      // Thick at the edge of the clearing, with glades, and thinner far out where haze covers it.
      const thick = inside ? 0.72 : (away < FAR ? 0.66 : 0.6 - (away - FAR) * 0.014) * (0.45 + 0.9 * noise(x * 0.21, z * 0.21, 4));
      if (chance > thick * (0.35 + 0.65 * detail)) {
        if (away < 4 && hash(x, z, 5) < 0.4 * detail) {
          const small = ["bush-1", "fern", "bush-2", "fern", "pebbles"][Math.floor(hash(x, z, 6) * 5)];
          placed.push({ piece: small, ...at, y, yaw: chance * 30, scale: 0.9 + hash(x, z, 7) * 0.6 });
        }
        continue;
      }
      const { near, far } = species(x, z, 8);
      const plain = away > FAR || detail < 0.5;
      const size = (inside ? 0.8 : Math.min(1.75, 0.95 + away * 0.05)) * (0.8 + hash(x, z, 9) * 0.55);
      placed.push({ piece: plain ? far : near, ...at, y: y - 0.03, yaw: hash(x, z, 10) * 6.28, scale: size, tint: foliageTint(x, z, 12) });
    }
  }
  return placed;
}
