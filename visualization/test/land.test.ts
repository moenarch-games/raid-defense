import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { boulder, GROVE_TREES, grove, meadow, standingTrees, wildWood } from "../src/game/land/growth";
import { besideWay, inLake, landHeight, outside, terrainOf } from "../src/game/land/terrain";
import type { SnapshotView } from "../src/simulationTypes";
import { entity, snapshot } from "./fixtures";

const hall = entity("town_hall", 10, 10, { health: 250, max_health: 250 });
const home = snapshot({ entities: [hall] });
const region = (status: SnapshotView["regions"][number]["status"]): SnapshotView["regions"][number] => ({
  id: 0,
  side: "east",
  status,
  first: { x: 21, z: 0 },
  last: { x: 27, z: 20 },
  survey_ticks_remaining: 0,
  explorer: null,
});
const frontier = (status: SnapshotView["regions"][number]["status"]) =>
  snapshot({ entities: [hall], grid_width: 28, regions: [region(status)] });
const center = ({ x, z }: { x: number; z: number }): [number, number] => [x - 10, z - 10];
const isTree = ({ piece }: { piece: string }) => /^(fir|oak|birch)/.test(piece);

describe("the land around the map", () => {
  test("is flat wherever somebody can build or walk, whatever the map's shape", () => {
    for (const now of [home, frontier("claimed")]) {
      const terrain = terrainOf(now);
      for (let z = 0; z < now.grid_height; z += 1) {
        for (let x = 0; x < now.grid_width; x += 1) {
          const [wx, wz] = center({ x, z });
          expect(outside(terrain, wx, wz)).toBeLessThan(0);
          for (const [dx, dz] of [[-0.5, -0.5], [0.5, 0.5], [0, 0]]) {
            expect(landHeight(terrain, wx + dx, wz + dz)).toBe(0);
          }
        }
      }
    }
  });

  test("rises to hills and falls to a lake, and leaves a dell to every gate", () => {
    const terrain = terrainOf(home);
    const { lake, ways } = terrain;
    expect(inLake(terrain, lake.x, lake.z)).toBeGreaterThan(0.9);
    expect(landHeight(terrain, lake.x, lake.z)).toBeLessThan(-1);
    expect(landHeight(terrain, 40, 40)).toBeGreaterThan(2);
    expect(ways).toHaveLength(4);
    for (const { x, z, dx, dz } of ways) {
      expect(besideWay(terrain, x + dx * 3, z + dz * 3)).toBeLessThan(1);
      expect(Math.abs(landHeight(terrain, x + dx * 3, z + dz * 3))).toBeLessThan(0.6);
    }
  });
});

describe("forests", () => {
  const forest = (stored: number) =>
    grove({ cell: { x: 4, z: 7 }, stored_wood: stored, wood_capacity: 80 });

  test("lose a tree for every share of wood that is cut, and show a stump instead", () => {
    expect([80, 79, 50, 20, 1, 0].map((stored) => standingTrees(stored, 80))).toEqual([5, 5, 3, 1, 1, 0]);
    expect(standingTrees(5, 0)).toBe(0);
    for (const stored of [80, 50, 20, 0]) {
      const plants = forest(stored);
      const standing = plants.filter(isTree).length;
      expect(standing).toBe(standingTrees(stored, 80));
      expect(plants.filter(({ piece }) => piece.startsWith("stump")).length).toBe(GROVE_TREES - standing);
    }
    // New trees come up as long as anything grows there.
    expect(forest(20).some(({ piece }) => piece.startsWith("sapling"))).toBe(true);
    expect(forest(0).some(({ piece }) => piece.startsWith("sapling"))).toBe(false);
  });

  test("keep their trees where they are, inside their cell", () => {
    expect(forest(80)).toEqual(forest(80));
    expect(forest(50).filter(isTree)).toEqual(forest(80).filter(isTree).slice(0, 3));
    for (const { x, z } of forest(80)) expect(Math.max(Math.abs(x), Math.abs(z))).toBeLessThan(0.5);
    expect(boulder({ x: 3, z: 3 })).toEqual(boulder({ x: 3, z: 3 }));
  });
});

describe("what grows by itself", () => {
  test("the wild wood stands only where nobody can go, and never in the way of a gate", () => {
    const terrain = terrainOf(home);
    const trees = wildWood(home, center, terrain, 1).filter(isTree);
    expect(trees.length).toBeGreaterThan(300);
    for (const { x, z } of trees) {
      expect(outside(terrain, x, z)).toBeGreaterThan(-0.5);
      expect(besideWay(terrain, x, z)).toBeGreaterThan(1);
    }
    expect(wildWood(home, center, terrain, 0).filter(isTree).length).toBeLessThan(trees.length * 0.6);
  });

  test("it covers a region until somebody has been there", () => {
    const inRegion = (now: SnapshotView) =>
      wildWood(now, center, terrainOf(now), 1).filter(({ x, z }) => x > 12 && x < 16.5 && Math.abs(z) < 9).length;
    expect(inRegion(frontier("unknown"))).toBeGreaterThan(20);
    expect(inRegion(frontier("discovered"))).toBe(0);
  });

  test("flowers leave the cells that are used", () => {
    const terrain = terrainOf(home);
    const all = meadow(home, new Set(), center, terrain);
    expect(all.length).toBeGreaterThan(10);
    const cell = (at: { x: number; z: number }) => `${Math.round(at.x) + 10}:${Math.round(at.z) + 10}`;
    const used = new Set(all.slice(0, 5).map(cell));
    expect(meadow(home, used, center, terrain).some((plant) => used.has(cell(plant)))).toBe(false);
  });

  test("the kits hold every piece that the land asks for", () => {
    const facts = new URL("../../assets/kits/raid-nature/raid-nature.descriptor.json", import.meta.url);
    expect(existsSync(facts)).toBe(true);
    const { pieces } = JSON.parse(readFileSync(facts, "utf8")) as { pieces: Record<string, unknown> };
    const now = frontier("unknown");
    const terrain = terrainOf(now);
    const asked = new Set([
      ...[80, 30, 0].flatMap((stored) =>
        Array.from({ length: 40 }, (_, x) => grove({ cell: { x, z: x * 3 }, stored_wood: stored, wood_capacity: 80 })).flat(),
      ),
      ...Array.from({ length: 20 }, (_, x) => boulder({ x, z: x })),
      ...meadow(now, new Set(), center, terrain),
      ...wildWood(now, center, terrain, 1),
      ...wildWood(now, center, terrain, 0),
    ].map(({ piece }) => piece));
    expect([...asked].filter((piece) => !(piece in pieces))).toEqual([]);
  });
});
