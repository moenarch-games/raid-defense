import { describe, expect, test } from "bun:test";
import {
  buildingParts,
  entranceYaw,
  filledSlots,
  gateYaw,
  housePiece,
  looksPlaceable,
  roadPiece,
  surroundings,
} from "../src/game/world/buildingLook";
import { advanceGait, gait, lookOf } from "../src/game/world/cast";
import { standing } from "../src/game/world/peopleKit";
import { Track, ViewClock } from "../src/game/world/timeline";
import { entity, snapshot } from "./fixtures";

const facts = (piece: string) => ({
  slots: { storage: 6, site: 5 }[piece]
    ? Array.from(
        { length: { storage: 6, site: 5 }[piece] ?? 0 },
        () => [0, 0, 0] as [number, number, number],
      )
    : [],
});
const hall = () => entity("town_hall", 10, 10, { health: 250, max_health: 250 });
const pieces = (building: ReturnType<typeof entity>, others: ReturnType<typeof entity>[] = []) =>
  buildingParts(
    building,
    surroundings(snapshot({ entities: [hall(), building, ...others] })),
    facts,
  ).map((part) => part.piece);

describe("buildings", () => {
  test("a tower rises from its site, then stands at its level", () => {
    const site = (stored: number) =>
      pieces(
        entity("tower", 4, 4, {
          tower_archetype: "cannon",
          health: 1,
          max_health: 1,
          stored_wood: stored,
          wood_capacity: 45,
          under_construction: true,
        }),
      );
    expect(site(0)).toEqual(["site"]);
    expect(site(8)).toEqual(["site", "log", "log", "log"]);
    expect(site(20)).toEqual(["site", "frame-stone", "scaffold"]);
    expect(site(40)).toEqual(["cannon-1", "scaffold"]);
    expect(
      pieces(
        entity("tower", 4, 4, {
          tower_archetype: "cannon",
          tower_level: 3,
          health: 90,
          max_health: 100,
        }),
      ),
    ).toEqual(["cannon-3"]);
  });

  test("damage shows once it is serious, and a fallen Town Hall lies in ruins", () => {
    const house = (health: number) => pieces(entity("house", 4, 4, { health, max_health: 90 }));
    const whole = housePiece({ x: 4, z: 4 });
    expect(house(80)).toEqual([whole]);
    expect(house(40)).toEqual([`${whole}-hurt`]);
    const fallen = entity("town_hall", 10, 10, { health: 0, max_health: 250 });
    expect(
      buildingParts(fallen, surroundings(snapshot({ entities: [fallen] })), facts).map(
        (part) => part.piece,
      ),
    ).toEqual(["town-hall-ruin"]);
  });

  test("a store fills visibly: something as soon as there is anything, everything only when it is full", () => {
    expect([0, 1, 80, 159, 160].map((wood) => filledSlots(wood, 160, 6))).toEqual([0, 1, 3, 5, 6]);
    expect(
      pieces(entity("storage_house", 4, 4, { stored_wood: 160, wood_capacity: 160 })),
    ).toHaveLength(7);
  });

  test("roads join their neighbors, whichever way they lead", () => {
    const [north, east, south, west] = [1, 2, 4, 8];
    expect(roadPiece(0)).toEqual({ piece: "road-single", yaw: 0 });
    expect(roadPiece(north | south)).toEqual({ piece: "road-straight", yaw: 0 });
    expect(roadPiece(east | west)).toEqual({ piece: "road-straight", yaw: -Math.PI / 2 });
    expect(roadPiece(west)).toEqual({ piece: "road-end", yaw: (-3 * Math.PI) / 2 });
    expect(roadPiece(south | west).piece).toBe("road-bend");
    expect(roadPiece(north | east | south | west).piece).toBe("road-cross");
    for (let sides = 0; sides < 16; sides += 1) expect(roadPiece(sides).piece).toStartWith("road-");
  });

  test("gates open along the road through them, and raiders' gates into the map", () => {
    const gate = entity("gate", 5, 5, { gate_open: true });
    const across = surroundings(
      snapshot({ entities: [gate, entity("road", 4, 5), entity("road", 6, 5)] }),
    );
    expect(gateYaw(gate.cell, across)).toBe(Math.PI / 2);
    expect(gateYaw(gate.cell, surroundings(snapshot({ entities: [gate] })))).toBe(0);
    expect(entranceYaw({ x: 10, z: 0 }, { x: 10, z: 10 })).toBe(0);
    expect(entranceYaw({ x: 20, z: 10 }, { x: 10, z: 10 })).toBe(Math.PI / 2);
  });

  test("the ghost warns where a building clearly cannot stand", () => {
    const now = snapshot({
      entities: [hall(), entity("house", 4, 4), entity("road", 5, 5)],
      roster: ["sawmill", "road"],
      sawmill_cost: 40,
      road_cost: 2,
    });
    const sawmill = { kind: "sawmill" } as const;
    expect(looksPlaceable(now, sawmill, { x: 3, z: 3 })).toBe(true);
    expect(looksPlaceable(now, sawmill, { x: 4, z: 4 })).toBe(false);
    expect(looksPlaceable(now, sawmill, { x: 11, z: 9 })).toBe(false);
    expect(looksPlaceable(now, sawmill, now.entrances[0])).toBe(false);
    // A building may take the place of a road, a second road may not.
    expect(looksPlaceable(now, sawmill, { x: 5, z: 5 })).toBe(true);
    expect(looksPlaceable(now, { kind: "road" }, { x: 5, z: 5 })).toBe(false);
    expect(looksPlaceable({ ...now, wood: 10 }, sawmill, { x: 3, z: 3 })).toBe(false);
  });
});

describe("people", () => {
  test("everybody keeps their face, and each rank of raiders has its own figure", () => {
    const person = entity("person", 1, 1, { id: 7 });
    expect(lookOf(person)).toEqual(
      lookOf({ ...person, person_state: "repairing" } as typeof person),
    );
    const ranks = (["advanced", "elite", "boss"] as const).map(
      (raider_archetype) => lookOf(entity("raider", 1, 1, { raider_archetype })).figure,
    );
    expect(ranks).toEqual(["raider-shield", "raider-brute", "raider-chief"]);
  });

  test("the pace of the legs follows the speed over the ground", () => {
    const free = { carrying: false, shield: false, fleeing: false };
    expect([1, 2, 5].map((speed) => gait(speed, free))).toEqual(["Walk_Brisk", "Jog", "Run"]);
    expect(gait(11, { ...free, carrying: true })).toBe("Run_Carry");
  });

  test("a planted foot stays where it is, however fast somebody runs", () => {
    const run = {
      seconds: 0.6667,
      speed: 2.85,
      stands: standing({ left: [[0, 0.1]], right: [[0.2667, 0.4]] }, 0.6667),
    };
    for (const speed of [2, 5, 11]) {
      // Within a stand, the share of the clip that passes covers exactly the ground that passes.
      const { phase, air } = advanceGait(0.01, 0.004, speed, run);
      expect((phase - 0.01) * run.seconds * run.speed).toBeCloseTo(speed * 0.004, 6);
      expect(air).toBe(0);
    }
    // In the air a sprinter glides instead of whirling the legs.
    const flight = advanceGait(0.2, 0.01, 11, run);
    expect((flight.phase - 0.2) / 0.01).toBeLessThan(2);
    expect(flight.air).toBeGreaterThan(0);
  });
});

describe("time", () => {
  test("the view follows the snapshots smoothly and stands still when they stop", () => {
    const clock = new ViewClock(100);
    expect(clock.hear(50)).toBe(true);
    const shown: number[] = [];
    for (let tick = 51; tick <= 70; tick += 1) {
      expect(clock.hear(tick)).toBe(false);
      for (let frame = 0; frame < 6; frame += 1) shown.push(clock.advance(1 / 60));
    }
    // An even flow: no frame stands and none jumps.
    expect(Math.min(...shown.slice(6))).toBeGreaterThan(0.08);
    expect(Math.max(...shown.slice(6))).toBeLessThan(0.3);
    for (let frame = 0; frame < 120; frame += 1) clock.advance(1 / 60);
    expect(clock.tick).toBe(70);
    expect(clock.advance(1 / 60)).toBe(0);
    // Another game, or an earlier moment of this one, starts over.
    expect(clock.hear(12)).toBe(true);
  });

  test("a track glides between the places it knows", () => {
    const track = new Track();
    track.record(1, 0, 0);
    track.record(2, 1, 0);
    track.record(4, 1, 2);
    expect(track.at(1.5)).toEqual({ x: 0.5, z: 0 });
    expect(track.at(3)).toEqual({ x: 1, z: 1 });
    expect(track.at(9)).toEqual({ x: 1, z: 2 });
  });
});
