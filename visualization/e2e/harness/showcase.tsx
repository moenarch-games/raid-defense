// Shows the battlefield without a game, to judge its art: /e2e/harness/showcase.html
//
//   ?scene=town      every building in every level, whole, hurt and half built, people and raiders
//   ?scene=village   a settlement as a good player has it; ?scene=horde a raid on the town
//   ?scene=start     the first minute of a game
//   ?scene=pass      a map with rocks
//   ?scene=frontier  land that is claimed, discovered, lost and unknown
//   &part=day|dusk|night  &eye=x,y,z  &target=x,y,z  &place=house (with the building in the hand)
//
// The snapshots are made up, but the picture is the game's own `GameWorld`. When everything has
// loaded, the page sets `data-ready` on its root.

import { _roots } from "@react-three/fiber";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { type PerspectiveCamera, Vector3 } from "three";
import { GameWorld } from "../../src/game/GameWorld";
import type { PlacementChoice } from "../../src/game/viewModel";
import type { TowerArchetype } from "../../src/scenarioOptions";
import type { EntityView, SnapshotView } from "../../src/simulationTypes";
import { entity, snapshot } from "../../test/fixtures";

const query = new URLSearchParams(location.search);
const vector = (name: string, standard: string) =>
  new Vector3(...(query.get(name) ?? standard).split(",").map(Number));

const whole = { health: 100, max_health: 100 };
const stock = (stored_wood: number, wood_capacity: number) => ({ stored_wood, wood_capacity });

function tower(archetype: TowerArchetype, level: number, x: number, z: number, more = {}) {
  return entity("tower", x, z, {
    ...whole,
    tower_archetype: archetype,
    tower_level: level,
    attack_range_milli: 5000,
    ammunition: archetype === "precision" ? 4 : 0,
    ammunition_capacity: archetype === "precision" ? 6 : 0,
    crew_needed: archetype === "siege" ? 2 : 0,
    crew_assigned: archetype === "siege" ? 2 : 0,
    crew_present: archetype === "siege" ? 2 : 0,
    ...more,
  });
}

const forest = (x: number, z: number, wood = 80) => entity("forest", x, z, stock(wood, 80));

function person(x: number, z: number, more: Partial<EntityView> = {}) {
  return entity("person", 0, 0, {
    x_milli: x * 1000,
    z_milli: z * 1000,
    cell: { x: Math.floor(x), z: Math.floor(z) },
    person_state: "to_storage",
    ...more,
  });
}

function raider(archetype: EntityView["raider_archetype"], x: number, z: number, more = {}) {
  return entity("raider", 0, 0, {
    x_milli: x * 1000,
    z_milli: z * 1000,
    cell: { x: Math.floor(x), z: Math.floor(z) },
    raider_archetype: archetype,
    ...whole,
    ...more,
  });
}

const FORESTS: [number, number, number?][] = [
  [3, 3], [4, 3, 50], [3, 4], [5, 2, 0], [16, 3], [17, 3], [17, 4, 20], [15, 2, 50],
  [2, 15], [3, 16, 50], [2, 16], [18, 15], [17, 17], [18, 16, 0], [14, 18], [5, 18, 50], [1, 8], [19, 7],
];

const hall = (more = {}) =>
  entity("town_hall", 10, 10, { health: 250, max_health: 250, ...stock(320, 500), ...more });

function town(): EntityView[] {
  const roads: [number, number][] = [
    ...[12, 13, 14, 15, 16, 17, 18].map((z): [number, number] => [10, z]),
    ...[12, 13, 14, 15, 16].map((x): [number, number] => [x, 10]),
    ...[4, 5, 6, 7, 8].map((x): [number, number] => [x, 10]),
    [9, 14], [8, 14], [7, 14], [11, 14], [12, 14], [13, 14],
  ];
  return [
    hall(),
    ...roads.map(([x, z]) => entity("road", x, z)),
    entity("house", 8, 13, whole),
    entity("house", 7, 13, whole),
    entity("house", 12, 13, whole),
    entity("house", 7, 7, whole),
    entity("house", 6, 13, { health: 40, max_health: 100, repair_wood_needed: 5 }),
    entity("sawmill", 5, 5, { ...whole, ...stock(14, 24) }),
    entity("sawmill", 15, 5, {
      ...whole,
      ...stock(4, 24),
      production_progress_ticks: 5,
      production_interval_ticks: 20,
    }),
    entity("storage_house", 13, 8, { ...whole, ...stock(150, 160) }),
    entity("storage_house", 14, 8, { ...whole, ...stock(60, 160) }),
    entity("workshop", 12, 15, { ...whole, ammunition: 5, ammunition_capacity: 8 }),
    entity("gate", 10, 18, { ...whole, gate_open: true }),
    entity("gate", 16, 10, { ...whole, gate_open: false }),
    tower("arrow", 1, 5, 8),
    tower("arrow", 2, 9, 17),
    tower("arrow", 3, 11, 17),
    tower("cannon", 1, 15, 11),
    tower("cannon", 2, 5, 11),
    tower("cannon", 3, 15, 9),
    tower("precision", 1, 7, 16),
    tower("precision", 2, 13, 16),
    tower("precision", 3, 8, 5),
    tower("siege", 1, 12, 5),
    tower("siege", 2, 14, 13),
    tower("siege", 3, 6, 16),
    tower("arrow", 0, 3, 12, stock(5, 25)),
    tower("arrow", 0, 4, 13, stock(14, 25)),
    tower("cannon", 0, 3, 14, stock(38, 45)),
    tower("cannon", 1, 17, 13, { health: 30, max_health: 100, repair_wood_needed: 9 }),
    ...FORESTS.map(([x, z, wood]) => forest(x, z, wood)),
    person(10.5, 13.4, { cargo_wood: 4 }),
    person(10.6, 15.2),
    person(8.4, 10.5, { cargo_wood: 4 }),
    person(13.4, 10.5),
    person(9.3, 12.6, { person_state: "idle_at_town_hall" }),
    person(11.7, 12.7, { person_state: "idle_at_town_hall" }),
    person(9.8, 14.5),
    person(16.8, 4.5, { person_state: "harvesting_forest" }),
    person(3.5, 5.4, { person_state: "harvesting_forest" }),
    entity("loot", 17, 11, stock(4, 4)),
  ];
}

const raiders = () => [
  raider("basic", 17.5, 10.5),
  raider("basic", 18.2, 10.2),
  raider("basic", 18.4, 10.9),
  raider("advanced", 17.8, 11.6, { health: 60 }),
  raider("advanced", 18.9, 10.6),
  raider("elite", 19.3, 11.2),
  raider("boss", 19.6, 9.8),
  raider("basic", 16.6, 12.4, { cargo_wood: 4, raider_escaping: true }),
];

const horde = () =>
  Array.from({ length: 22 }, (_, index) =>
    raider(
      "basic",
      9.3 + (index % 5) * 0.55 + (index % 3) * 0.12,
      15.2 + Math.floor(index / 5) * 0.75 + (index % 2) * 0.2,
    ),
  );

/** A settlement as a good player has it after some raids: streets, houses, work and towers. */
function village(): EntityView[] {
  const line = (from: number, to: number) =>
    Array.from({ length: to - from + 1 }, (_, index) => from + index);
  const roads: [number, number][] = [
    ...line(12, 19).map((z): [number, number] => [10, z]),
    ...line(12, 19).map((x): [number, number] => [x, 10]),
    ...line(1, 8).map((x): [number, number] => [x, 10]),
    ...line(4, 9).map((x): [number, number] => [x, 14]),
    ...line(11, 14).map((x): [number, number] => [x, 14]),
  ];
  const houses: [number, number][] = [
    [9, 13],
    [8, 13],
    [6, 13],
    [5, 13],
    [11, 13],
    [13, 13],
    [8, 15],
    [6, 15],
    [12, 15],
    [7, 9],
    [6, 11],
  ];
  return [
    hall(),
    ...roads.map(([x, z]) => entity("road", x, z)),
    ...houses.map(([x, z]) => entity("house", x, z, whole)),
    entity("sawmill", 4, 7, { ...whole, ...stock(16, 24) }),
    entity("sawmill", 15, 6, { ...whole, ...stock(12, 24) }),
    entity("storage_house", 13, 8, { ...whole, ...stock(150, 160) }),
    entity("storage_house", 12, 7, { ...whole, ...stock(90, 160) }),
    entity("workshop", 14, 12, { ...whole, ammunition: 6, ammunition_capacity: 8 }),
    entity("gate", 10, 18, { ...whole, gate_open: true }),
    tower("arrow", 2, 9, 17),
    tower("precision", 3, 11, 17),
    tower("cannon", 3, 17, 9),
    tower("arrow", 3, 17, 11),
    tower("cannon", 2, 3, 9),
    tower("arrow", 2, 3, 11),
    tower("siege", 2, 7, 6),
    tower("precision", 2, 11, 5),
    tower("arrow", 1, 7, 17),
    ...FORESTS.map(([x, z, wood]) => forest(x, z, wood)),
    person(10.4, 13.2, { cargo_wood: 4 }),
    person(10.6, 15.6),
    person(7.4, 10.4, { cargo_wood: 4 }),
    person(13.6, 10.5),
    person(9.2, 12.7, { person_state: "idle_at_town_hall" }),
    person(11.8, 12.6, { person_state: "idle_at_town_hall" }),
    person(7.6, 14.5),
    person(5.6, 14.5, { cargo_wood: 4 }),
    person(16.8, 4.5, { person_state: "harvesting_forest" }),
    person(3.5, 5.4, { person_state: "harvesting_forest" }),
  ];
}

const start = () => [
  hall({ stored_wood: 180 }),
  ...FORESTS.map(([x, z]) => forest(x, z)),
  ...[9.3, 10.5, 11.7].map((x) => person(x, 12.6, { person_state: "idle_at_town_hall" })),
];

const pass = () => [
  ...start().filter((one) => one.cell.z !== 5 && one.cell.z !== 15),
  ...Array.from({ length: 21 }, (_, x) => x)
    .filter((x) => x !== 10 && x !== 4 && x !== 15)
    .flatMap((x) => [entity("rock", x, 5), entity("rock", x, 15)]),
];

const part = query.get("part") ?? "day";

const SCENES: Record<string, () => Partial<SnapshotView>> = {
  town: () => ({ entities: [...town(), ...(part === "night" ? raiders() : [])] }),
  start: () => ({ entities: start() }),
  village: () => ({ entities: village() }),
  horde: () => ({ entities: [...town(), ...horde()] }),
  pass: () => ({
    entities: pass(),
    entrances: [
      { x: 10, z: 0 },
      { x: 10, z: 20 },
    ],
  }),
  frontier: () => ({
    grid_width: 28,
    grid_height: 28,
    entrances: [
      { x: 10, z: 0 },
      { x: 0, z: 10 },
      { x: 27, z: 10 },
      { x: 10, z: 27 },
    ],
    regions: [
      {
        id: 0,
        side: "east",
        status: query.get("east") ?? "claimed",
        first: { x: 21, z: 0 },
        last: { x: 27, z: 20 },
        survey_ticks_remaining: 0,
        explorer: null,
      },
      {
        id: 1,
        side: "south",
        status: query.get("south") ?? "unknown",
        first: { x: 0, z: 21 },
        last: { x: 20, z: 27 },
        survey_ticks_remaining: 0,
        explorer: null,
      },
    ] as SnapshotView["regions"],
    entities: [
      ...town(),
      entity("outpost", 24, 10, { ...whole, ...stock(20, 40) }),
      forest(25, 5),
      forest(23, 16),
      forest(8, 24),
      ...(query.get("south") === "lost"
        ? [entity("house", 6, 23, { ...whole, active: false })]
        : []),
    ],
  }),
};

const base = snapshot({
  tick: 1000,
  wood: 900,
  is_night: part === "night",
  is_rallying: part === "dusk",
  houses_unlocked: true,
  roster: [
    "sawmill",
    "storage_house",
    "house",
    "road",
    "gate",
    "workshop",
    "outpost",
    "arrow",
    "cannon",
    "precision",
    "siege",
  ],
  ...(SCENES[query.get("scene") ?? "town"] ?? SCENES.town)(),
});

function placementOf(name: string): PlacementChoice {
  return ["arrow", "cannon", "precision", "siege"].includes(name)
    ? { kind: "tower", archetype: name as TowerArchetype }
    : ({ kind: name } as PlacementChoice);
}

function cellOf(text: string | null) {
  if (!text) return null;
  const [x, z] = text.split(",").map(Number);
  return { x, z };
}

function Showcase() {
  const [now, setNow] = useState(base);
  useEffect(() => {
    // Time goes on, so that towers and people settle, but nobody moves.
    const timer = setInterval(() => setNow((old) => ({ ...old, tick: old.tick + 1 })), 100);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    const wait = setInterval(() => {
      const canvas = document.querySelector("canvas");
      const state = canvas && _roots.get(canvas)?.store.getState();
      if (!canvas || !state?.controls) return;
      const controls = state.controls as unknown as { target: Vector3; minDistance: number; update(): void };
      // Pictures may be taken from nearer than a player can go.
      controls.minDistance = 1;
      Object.assign(window, { world: state });
      (state.camera as PerspectiveCamera).position.copy(vector("eye", "15,18,19"));
      controls.target.copy(vector("target", "0,0.4,0"));
      controls.update();
      if (canvas.dataset.people !== "ready") return;
      clearInterval(wait);
      setTimeout(() => {
        document.documentElement.dataset.ready = "yes";
      }, 1500);
    }, 100);
    return () => clearInterval(wait);
  }, []);
  const place = query.get("place");
  return (
    <GameWorld
      snapshot={now}
      selectedCell={cellOf(query.get("cell"))}
      placement={place ? placementOf(place) : null}
      onSelectCell={() => {}}
      onPlace={() => {}}
      subscribeCues={() => () => {}}
      onViewLost={() => {}}
    />
  );
}

createRoot(document.getElementById("showcase-root") as HTMLElement).render(<Showcase />);
