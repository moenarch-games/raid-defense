import type { CellView, EntityView, SnapshotView } from "../../simulationTypes";
import {
  deriveBuildOptions,
  isTownCell,
  type PlacementChoice,
  regionAt,
  samePlacement,
  townHall,
} from "../viewModel";
import type { PieceFacts } from "./pieceKit";

// Which pieces of the settlement kit show a building, from what the snapshot says of it: how far
// it is built, how damaged it is, how much it holds. Pure presentation: nothing here is a rule,
// and the same building always looks the same.

export type Vector = [number, number, number];
export type Part = { piece: string; at: Vector; yaw?: number; tint?: number };

/** Below this share of its health a building shows its wounds. */
export const HURT_BELOW = 0.6;
/** Below this share it burns. */
export const BURNS_BELOW = 0.35;
/** Color over buildings in land that is not secured. */
export const IDLE_TINT = 0x8f98a0;

export function healthRatio(entity: Pick<EntityView, "health" | "max_health">) {
  return entity.max_health > 0 ? entity.health / entity.max_health : 1;
}

/** How full a store is, 0 to 1. */
export function fillRatio(stored: number, capacity: number) {
  return capacity > 0 ? Math.min(1, stored / capacity) : 0;
}

/** Places of `slots` to fill. The first piece shows as soon as there is anything, the last only when full. */
export function filledSlots(stored: number, capacity: number, slots: number) {
  if (stored <= 0 || capacity <= 0) return 0;
  if (stored >= capacity) return slots;
  return Math.max(1, Math.min(slots - 1, Math.round((stored / capacity) * slots)));
}

// Sides of a cell, in the order of the bits: north (-z), east, south, west.
const SIDES = [
  { x: 0, z: -1 },
  { x: 1, z: 0 },
  { x: 0, z: 1 },
  { x: -1, z: 0 },
] as const;

/** Which sides a road goes on to, as bits. */
export function roadSides(cell: CellView, joins: (cell: CellView) => boolean) {
  return SIDES.reduce(
    (bits, side, index) =>
      bits | (joins({ x: cell.x + side.x, z: cell.z + side.z }) ? 1 << index : 0),
    0,
  );
}

// The kit's road pieces with the sides they go on to when they are not turned.
const ROADS: [string, number][] = [
  ["road-single", 0b0000],
  ["road-end", 0b0001],
  ["road-straight", 0b0101],
  ["road-bend", 0b0011],
  ["road-tee", 0b0111],
  ["road-cross", 0b1111],
];

/** The road piece for these sides, and its turn. */
export function roadPiece(sides: number): { piece: string; yaw: number } {
  for (const [piece, open] of ROADS) {
    for (let quarter = 0; quarter < 4; quarter += 1) {
      // Turned a quarter to the right, north becomes east.
      const turned = ((open << quarter) | (open >> (4 - quarter))) & 0b1111;
      if (turned === sides) return { piece, yaw: quarter === 0 ? 0 : (-quarter * Math.PI) / 2 };
    }
  }
  return { piece: "road-cross", yaw: 0 };
}

/** What the cells around a building hold, as far as its look depends on it. */
export type Surroundings = {
  roads: ReadonlySet<string>;
  /** Cells nobody can walk through. */
  blocked: ReadonlySet<string>;
  town: CellView | undefined;
};

export const cellKey = (cell: CellView) => `${cell.x}:${cell.z}`;

const BLOCKING = new Set<EntityView["kind"]>([
  "tower",
  "sawmill",
  "storage_house",
  "house",
  "workshop",
  "outpost",
  "forest",
  "rock",
]);

export function surroundings(snapshot: SnapshotView): Surroundings {
  const roads = new Set<string>();
  const blocked = new Set<string>();
  for (const entity of snapshot.entities) {
    if (entity.kind === "road" || entity.kind === "gate") roads.add(cellKey(entity.cell));
    if (BLOCKING.has(entity.kind)) blocked.add(cellKey(entity.cell));
  }
  return { roads, blocked, town: townHall(snapshot)?.cell };
}

/** Which way through a gate leads: 0 along z, a quarter turn along x. */
export function gateYaw(cell: CellView, { roads, blocked }: Surroundings) {
  const weight = (x: number, z: number) => {
    const key = cellKey({ x: cell.x + x, z: cell.z + z });
    return roads.has(key) ? 2 : blocked.has(key) ? -1 : 0;
  };
  const alongZ = weight(0, -1) + weight(0, 1);
  const alongX = weight(-1, 0) + weight(1, 0);
  return alongX > alongZ ? Math.PI / 2 : 0;
}

/** Which way a raiders' gate on the edge of the map leads. */
export function entranceYaw(cell: CellView, town: CellView | undefined) {
  if (!town) return 0;
  return Math.abs(cell.x - town.x) > Math.abs(cell.z - town.z) ? Math.PI / 2 : 0;
}

type Facts = (piece: string) => PieceFacts;

function stock(piece: string, building: string, count: number, facts: Facts, yaw = 0): Part[] {
  return (facts(building).slots ?? []).slice(0, count).map((at, index) => ({
    piece,
    at,
    // A stack put down by hand is never quite straight.
    yaw: yaw + (((index * 7) % 5) - 2) * 0.03,
  }));
}

/** A building site: what was delivered lies ready, then the walls rise behind a scaffold. */
function site(entity: EntityView, finished: string, frame: string, facts: Facts): Part[] {
  const ratio = fillRatio(entity.stored_wood, entity.wood_capacity);
  const parts: Part[] = [{ piece: "site", at: [0, 0, 0] }];
  if (ratio < 0.34) return [...parts, ...stock("log", "site", Math.ceil(ratio * 15), facts)];
  if (ratio < 0.67)
    return [...parts, { piece: frame, at: [0, 0, 0] }, { piece: "scaffold", at: [0, 0, 0] }];
  return [
    { piece: finished, at: [0, 0, 0] },
    { piece: "scaffold", at: [0, 0, 0] },
  ];
}

const FRAMES: Record<string, string> = {
  arrow: "frame-timber",
  cannon: "frame-stone",
  precision: "frame-stone",
  siege: "frame-stone",
};

/** The main piece of a building that stands, whole or hurt. */
function body(piece: string, entity: EntityView) {
  return healthRatio(entity) < HURT_BELOW ? `${piece}-hurt` : piece;
}

/** No street looks like the next: which house stands on a cell follows from the cell. */
const HOUSES = ["house", "house-tall", "house", "house-thatch", "house-tall"] as const;
export function housePiece({ x, z }: CellView) {
  return HOUSES[(x * 2 + z * 3) % HOUSES.length];
}

/** The kit's name for a finished building; null for what is no building. */
export function finishedPiece(
  entity: Pick<EntityView, "kind" | "tower_archetype" | "tower_level" | "cell">,
): string | null {
  switch (entity.kind) {
    case "town_hall":
      return "town-hall";
    case "tower":
      return `${entity.tower_archetype ?? "arrow"}-${Math.min(3, Math.max(1, entity.tower_level))}`;
    case "sawmill":
      return "sawmill";
    case "storage_house":
      return "storage";
    case "house":
      return housePiece(entity.cell);
    case "workshop":
      return "workshop";
    case "outpost":
      return "outpost";
    case "gate":
      return "gate";
    default:
      return null;
  }
}

/** Everything of a building that stands still, about the middle of its cell. */
export function buildingParts(entity: EntityView, around: Surroundings, facts: Facts): Part[] {
  const finished = finishedPiece(entity);
  if (entity.kind === "road") {
    const joins = (cell: CellView) =>
      around.roads.has(cellKey(cell)) ||
      (around.town !== undefined && isTownCell(cell, around.town));
    const { piece, yaw } = roadPiece(roadSides(entity.cell, joins));
    return [{ piece, at: [0, 0, 0], yaw }];
  }
  if (entity.kind === "loot") return [{ piece: "loot", at: [0, 0, 0], yaw: (entity.id % 8) * 0.4 }];
  if (finished === null) return [];

  if (entity.kind === "tower" && entity.tower_level === 0) {
    return site(entity, finished, FRAMES[entity.tower_archetype ?? "arrow"], facts);
  }
  if (entity.kind === "outpost" && entity.under_construction) {
    return site(entity, "outpost", "outpost-walls", facts);
  }
  if (entity.kind === "gate") {
    const yaw = gateYaw(entity.cell, around);
    if (entity.under_construction) {
      return site(entity, "gate", "frame-timber", facts).map((part) => ({ ...part, yaw }));
    }
    return [{ piece: body("gate", entity), at: [0, 0, 0], yaw }];
  }

  const { stored_wood: wood, wood_capacity: room } = entity;
  const slots = facts(finished).slots?.length ?? 0;
  const parts: Part[] = [{ piece: body(finished, entity), at: [0, 0, 0] }];
  switch (entity.kind) {
    case "town_hall":
      if (entity.health <= 0) return [{ piece: "town-hall-ruin", at: [0, 0, 0] }];
      if (facts(finished).fire)
        parts.push({ piece: "campfire", at: facts(finished).fire ?? [0, 0, 0] });
      return [...parts, ...stock("bundle", finished, filledSlots(wood, room, slots), facts)];
    case "storage_house":
      return [...parts, ...stock("bundle", finished, filledSlots(wood, room, slots), facts)];
    case "sawmill":
      return [...parts, ...stock("log", finished, filledSlots(wood, room, slots), facts)];
    case "outpost":
      return [
        ...parts,
        ...stock("log", finished, filledSlots(wood, room, slots), facts, Math.PI / 2),
      ];
    case "workshop":
      return [
        ...parts,
        ...stock(
          "ammunition",
          finished,
          filledSlots(entity.ammunition, entity.ammunition_capacity, slots),
          facts,
        ),
      ];
    default:
      return parts;
  }
}

/** What stays for a while where a building was destroyed. */
export function ruinPiece(entity: EntityView): string | null {
  if (entity.kind === "tower" && entity.tower_archetype !== "arrow") return "ruin-stone";
  return finishedPiece(entity) === null ? null : "ruin-timber";
}

// ---- placing

/** The pieces of a building before it stands: whole, as it will look. */
export function placementPieces(
  placement: PlacementChoice,
  cell: CellView,
  around: Surroundings,
): Part[] {
  switch (placement.kind) {
    case "road": {
      const joins = (other: CellView) =>
        around.roads.has(cellKey(other)) ||
        (around.town !== undefined && isTownCell(other, around.town));
      const { piece, yaw } = roadPiece(roadSides(cell, joins));
      return [{ piece, at: [0, 0.03, 0], yaw }];
    }
    case "gate":
      return [{ piece: "gate", at: [0, 0, 0], yaw: gateYaw(cell, around) }];
    case "storage_house":
      return [{ piece: "storage", at: [0, 0, 0] }];
    case "house":
      return [{ piece: housePiece(cell), at: [0, 0, 0] }];
    case "tower":
      return [{ piece: `${placement.archetype}-1`, at: [0, 0, 0] }];
    default:
      return [{ piece: placement.kind, at: [0, 0, 0] }];
  }
}

/**
 * Whether the ghost shows that the building can stand here. Only a hint, from what the snapshot
 * tells: whether it closes the last way is for the simulation to say when the player places it.
 */
export function looksPlaceable(
  snapshot: SnapshotView,
  placement: PlacementChoice,
  cell: CellView,
): boolean {
  const town = townHall(snapshot)?.cell;
  if (town && isTownCell(cell, town)) return false;
  if (snapshot.entrances.some((entrance) => cellKey(entrance) === cellKey(cell))) return false;
  const here = snapshot.entities.filter(
    (entity) =>
      cellKey(entity.cell) === cellKey(cell) &&
      !["person", "raider", "projectile", "loot"].includes(entity.kind),
  );
  // A building may take the place of a road.
  if (here.some((entity) => entity.kind !== "road" || placement.kind === "road")) return false;
  const status = regionAt(snapshot, cell)?.status;
  const outpost = placement.kind === "outpost";
  if (
    outpost
      ? status !== "discovered" && status !== "lost"
      : status !== undefined && status !== "claimed"
  )
    return false;

  return deriveBuildOptions(snapshot).some(
    (option) => option.available && samePlacement(option.placement, placement),
  );
}
