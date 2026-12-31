import type { CellView, RegionView, SnapshotView } from "../../simulationTypes";
import { townHall } from "../viewModel";

// The shape of the land around the map, as plain numbers: the cells people play on are flat, hills
// rise beyond them, a lake lies behind the far corner, and a dell leads to every gate. Trees,
// grass, ground and water all ask here, so they agree. Nothing of it reaches the simulation.

export type Rect = { left: number; right: number; top: number; bottom: number };

export type Terrain = {
  /** The home map and its frontier regions, in world metres; the Town Hall is the origin. */
  rects: readonly Rect[];
  /** Around all of them. */
  bounds: Rect;
  /** Where the ways through the raiders' gates leave the map, and which way they go on. */
  ways: readonly { x: number; z: number; dx: number; dz: number }[];
  lake: { x: number; z: number; radius: number };
};

/** How high the water of the lake stands. The land it lies in is lower. */
export const WATER = -0.34;

const smooth = (from: number, to: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** A number from 0 to 1 that is always the same for the same cell and question. */
export function hash(x: number, z: number, question = 0): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ Math.imul(question, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 0xffffffff;
}

/** Smooth noise from 0 to 1. */
export function noise(x: number, z: number, question = 0): number {
  const [i, k] = [Math.floor(x), Math.floor(z)];
  const [u, v] = [smooth(0, 1, x - i), smooth(0, 1, z - k)];
  const near = hash(i, k, question) * (1 - u) + hash(i + 1, k, question) * u;
  const far = hash(i, k + 1, question) * (1 - u) + hash(i + 1, k + 1, question) * u;
  return near * (1 - v) + far * v;
}

/** The home map ends where the first frontier region begins. */
export function homeSize({ grid_width, grid_height, regions }: Pick<SnapshotView, "grid_width" | "grid_height" | "regions">) {
  const first = (side: RegionView["side"]) => regions.find((region) => region.side === side)?.first;
  return { width: first("east")?.x ?? grid_width, height: first("south")?.z ?? grid_height };
}

export function terrainOf(snapshot: SnapshotView): Terrain {
  const town = townHall(snapshot)?.cell ?? { x: 0, z: 0 };
  const home = homeSize(snapshot);
  const rect = (first: CellView, last: CellView): Rect => ({
    left: first.x - town.x - 0.5,
    right: last.x - town.x + 0.5,
    top: first.z - town.z - 0.5,
    bottom: last.z - town.z + 0.5,
  });
  const rects = [
    rect({ x: 0, z: 0 }, { x: home.width - 1, z: home.height - 1 }),
    ...snapshot.regions.map(({ first, last }) => rect(first, last)),
  ];
  const bounds = {
    left: Math.min(...rects.map((one) => one.left)),
    right: Math.max(...rects.map((one) => one.right)),
    top: Math.min(...rects.map((one) => one.top)),
    bottom: Math.max(...rects.map((one) => one.bottom)),
  };
  const ways = snapshot.entrances.map((gate) => {
    const [x, z] = [gate.x - town.x, gate.z - town.z];
    // It leaves the map over the nearest edge.
    const out = [
      { dx: -1, dz: 0, far: gate.x },
      { dx: 1, dz: 0, far: snapshot.grid_width - 1 - gate.x },
      { dx: 0, dz: -1, far: gate.z },
      { dx: 0, dz: 1, far: snapshot.grid_height - 1 - gate.z },
    ].sort((a, b) => a.far - b.far)[0];
    return { x, z, dx: out.dx, dz: out.dz };
  });
  return { rects, bounds, ways, lake: { x: bounds.left - 8.5, z: bounds.top - 6.5, radius: 9 } };
}

/** How far a point lies outside the map; negative inside. */
export function outside({ rects }: Terrain, x: number, z: number): number {
  let least = Infinity;
  for (const { left, right, top, bottom } of rects) {
    const dx = Math.max(left - x, x - right);
    const dz = Math.max(top - z, z - bottom);
    const away = dx > 0 && dz > 0 ? Math.hypot(dx, dz) : Math.max(dx, dz);
    if (away < least) least = away;
  }
  return least;
}

/** How far a point outside lies from the middle of the nearest way out of the map. */
export function besideWay({ ways }: Terrain, x: number, z: number): number {
  let least = Infinity;
  for (const way of ways) {
    const along = (x - way.x) * way.dx + (z - way.z) * way.dz;
    if (along < -0.5) continue;
    // The way winds as it goes on into the hills.
    const bend = Math.sin(along * 0.32 + way.x) * Math.min(2.2, along * 0.16);
    least = Math.min(least, Math.abs((x - way.x) * way.dz - (z - way.z) * way.dx + bend));
  }
  return least;
}

/** 1 in the middle of the lake, 0 where it has no hold on the land. */
export function inLake(terrain: Terrain, x: number, z: number): number {
  const { lake } = terrain;
  const ripple = (noise(x * 0.24, z * 0.24, 5) - 0.5) * 5.5;
  const away = Math.hypot(x - lake.x, (z - lake.z) * 1.15) + ripple;
  return (1 - smooth(lake.radius * 0.72, lake.radius * 1.12, away)) * smooth(0.6, 2.6, outside(terrain, x, z));
}

/** How high the land is. On the map it is 0. */
export function landHeight(terrain: Terrain, x: number, z: number): number {
  const away = outside(terrain, x, z);
  if (away <= 0.4) return 0;
  const dell = smooth(0.9, 5, besideWay(terrain, x, z));
  const rolling = noise(x * 0.11, z * 0.11, 1) * 0.65 + noise(x * 0.27, z * 0.27, 2) * 0.35;
  const hills = smooth(2.5, 26, away) * (1.2 + 7.5 * rolling) + smooth(24, 70, away) * 9 * noise(x * 0.035, z * 0.035, 3);
  const bumps = smooth(0.5, 3, away) * (noise(x * 0.5, z * 0.5, 4) - 0.35) * 0.5;
  const lake = inLake(terrain, x, z);
  // Towards the lake the hills run out into a low shore.
  const near = Math.hypot(x - terrain.lake.x, z - terrain.lake.z) / terrain.lake.radius;
  const shore = smooth(0.95, 2.1, near);
  return (hills * (0.22 + 0.78 * dell) + bumps * dell) * shore * (1 - lake) - lake * 1.5;
}
