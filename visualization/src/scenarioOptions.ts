import { createScenarioOptions, STANDARD_SCENARIO } from "./scenarios";

export const ARMOR_CLASSES = ["light", "armored", "heavy"] as const;
export type ArmorClass = (typeof ARMOR_CLASSES)[number];

export const RAIDER_ARCHETYPES = ["basic", "advanced", "elite", "boss"] as const;
export type RaiderArchetype = (typeof RAIDER_ARCHETYPES)[number];

export const TOWER_ARCHETYPES = ["arrow", "cannon", "precision", "siege"] as const;
export type TowerArchetype = (typeof TOWER_ARCHETYPES)[number];

/** Everything a scenario can let the player build. */
export const BUILDABLES = [
  "sawmill",
  "storage_house",
  "house",
  "road",
  "gate",
  "workshop",
  "outpost",
  ...TOWER_ARCHETYPES,
] as const;
export type Buildable = (typeof BUILDABLES)[number];

export const FRONTIER_SIDES = ["east", "south"] as const;
export type FrontierSide = (typeof FRONTIER_SIDES)[number];

/** A region beyond the home map that the scenario offers. */
export type FrontierRegionRules = {
  side: FrontierSide;
  forest_tile_count: number;
  forest_tile_wood: number;
};

export const MAP_EDGES = ["north", "east", "south", "west"] as const;

/** The shape of the home map: which gates raiders use, and rocks as [x, z] pairs. */
export type MapRules = {
  gates: (typeof MAP_EDGES)[number][];
  landmarks: [number, number][];
};

export const OBJECTIVE_KINDS = [
  "store_wood",
  "lose_at_most",
  "keep_town_hall",
  "hold_regions",
] as const;
export type ObjectiveKind = (typeof OBJECTIVE_KINDS)[number];

export type ObjectiveRules = { kind: ObjectiveKind; target: number };

const TARGETINGS = ["nearest", "heaviest_armor"] as const;

/** Percentage of a tower's damage that takes effect against each armor class. */
export type DamageEffectiveness = Record<`${ArmorClass}_percent`, number>;

export type RaiderRules = {
  armor: ArmorClass;
  health: number;
  damage: number;
  speed_milli: number;
  wood_steal: number;
};

export type RaiderCatalog = Record<RaiderArchetype, RaiderRules>;

export type WaveGroup = {
  archetype: RaiderArchetype;
  count: number;
};

export type ScenarioWave = {
  groups: WaveGroup[];
};

export type TowerLevelRules = {
  damage: number;
  range_milli: number;
  cooldown_ticks: number;
  projectile_speed_milli: number;
  upgrade_cost: number | null;
};

export type TowerArchetypeRules = {
  build_cost: number;
  effectiveness: DamageEffectiveness;
  targeting: (typeof TARGETINGS)[number];
  /** Shots the tower can hold; zero means that it needs no ammunition. */
  ammunition_capacity: number;
  /** Workers who have to be inside before the tower fires. */
  crew: number;
  /** Radius in which every raider is hit; zero hits only the target. */
  splash_radius_milli: number;
  unlock_completed_waves: number;
  levels: [TowerLevelRules, TowerLevelRules, TowerLevelRules];
};

export type ScenarioTowerRules = {
  max_level: number;
  max_health: number;
} & Record<TowerArchetype, TowerArchetypeRules>;

/** World rules that are whole numbers, with the range the editor and saves accept. */
export const WORLD_NUMBER_RANGES = {
  starting_wood: [0, 500],
  starting_people: [1, 0xffff],
  house_unlock_completed_waves: [0, 0xffff_ffff],
  forest_tile_count: [1, 0xffff],
  forest_tile_wood: [1, 0xffff_ffff],
  forest_regrowth_amount: [1, 0xffff],
  forest_regrowth_interval_ticks: [1, 0xffff],
  sawmill_output: [1, 0xffff],
  sawmill_interval_ticks: [1, 0xffff],
  sawmill_local_wood_capacity: [1, 0xffff_ffff],
  day_length_ticks: [1, 0xffff],
  raid_rally_ticks: [1, 0xffff],
  raid_spawn_interval_ticks: [1, 0xffff],
} as const;

export type ScenarioWorldRules = Record<keyof typeof WORLD_NUMBER_RANGES, number> & {
  automatic_raids: boolean;
  pause_economy_during_raids: boolean;
};

export type ScenarioOptions = {
  /** The authored scenario this one is, or was edited from. */
  id: string;
  /** Compatibility fields for callers that still use named world presets. Explicit world values win. */
  starting_supplies: "lean" | "standard" | "rich";
  forest_density: "sparse" | "standard" | "dense";
  forest_regrowth: "slow" | "standard" | "fast";
  sawmill_throughput: "slow" | "standard" | "fast";
  /** Compatibility fields for non-editor callers. Explicit waves are authoritative. */
  raid_size: "standard";
  raider_strength: "standard";
  day_length: "short" | "standard" | "long";
  raid_timing: "standard" | "manual";
  raid_economy: "standard" | "continuous";
  world: ScenarioWorldRules;
  roster: Buildable[];
  frontier: FrontierRegionRules[];
  map: MapRules;
  objectives: ObjectiveRules[];
  raiders: RaiderCatalog;
  waves: ScenarioWave[];
  towers: ScenarioTowerRules;
};

export function createStandardScenarioOptions(): ScenarioOptions {
  return createScenarioOptions(STANDARD_SCENARIO.id);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isOneOf<T extends string>(value: unknown, values: readonly T[]): value is T {
  return typeof value === "string" && values.includes(value as T);
}

function isInteger(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}

function isRaiderRules(value: unknown): value is RaiderRules {
  if (!isObject(value)) return false;
  return (
    isOneOf(value.armor, ARMOR_CLASSES) &&
    isInteger(value.health, 1, 0xffff) &&
    isInteger(value.damage, 1, 0xffff) &&
    isInteger(value.speed_milli, 1, 0xffff) &&
    isInteger(value.wood_steal, 1, 0xffff_ffff)
  );
}

function isWave(value: unknown): value is ScenarioWave {
  if (!isObject(value) || !Array.isArray(value.groups) || value.groups.length < 1 || value.groups.length > 8) {
    return false;
  }
  return value.groups.every(
    (group) =>
      isObject(group) &&
      isOneOf(group.archetype, RAIDER_ARCHETYPES) &&
      isInteger(group.count, 1, 0xffff),
  );
}

function isTowerLevel(value: unknown): value is TowerLevelRules {
  if (!isObject(value)) return false;
  return (
    isInteger(value.damage, 0, 0xffff) &&
    isInteger(value.range_milli, 0, 0x7fff_ffff) &&
    isInteger(value.cooldown_ticks, 0, 0xff) &&
    isInteger(value.projectile_speed_milli, 0, 0xffff) &&
    (value.upgrade_cost === null || isInteger(value.upgrade_cost, 0, 0xffff_ffff))
  );
}

function isEffectiveness(value: unknown): value is DamageEffectiveness {
  return (
    isObject(value) && ARMOR_CLASSES.every((armor) => isInteger(value[`${armor}_percent`], 1, 0xffff))
  );
}

function isTowerArchetype(value: unknown): value is TowerArchetypeRules {
  return (
    isObject(value) &&
    isInteger(value.build_cost, 0, 0xffff_ffff) &&
    isEffectiveness(value.effectiveness) &&
    isOneOf(value.targeting, TARGETINGS) &&
    isInteger(value.ammunition_capacity, 0, 0xffff) &&
    isInteger(value.crew, 0, 0xffff) &&
    isInteger(value.splash_radius_milli, 0, 0x7fff_ffff) &&
    isInteger(value.unlock_completed_waves, 0, 0xffff_ffff) &&
    Array.isArray(value.levels) &&
    value.levels.length === 3 &&
    value.levels.every(isTowerLevel)
  );
}

function isTowerRules(value: unknown): value is ScenarioTowerRules {
  return (
    isObject(value) &&
    isInteger(value.max_level, 1, 3) &&
    isInteger(value.max_health, 1, 0xffff) &&
    TOWER_ARCHETYPES.every((archetype) => isTowerArchetype(value[archetype]))
  );
}

function isWorldRules(value: unknown): value is ScenarioWorldRules {
  return (
    isObject(value) &&
    Object.entries(WORLD_NUMBER_RANGES).every(([name, [min, max]]) =>
      isInteger(value[name], min, max),
    ) &&
    typeof value.automatic_raids === "boolean" &&
    typeof value.pause_economy_during_raids === "boolean"
  );
}

function isFrontier(value: unknown): value is FrontierRegionRules[] {
  return (
    Array.isArray(value) &&
    value.length <= FRONTIER_SIDES.length &&
    new Set(value.map((region) => (isObject(region) ? region.side : null))).size === value.length &&
    value.every(
      (region) =>
        isObject(region) &&
        isOneOf(region.side, FRONTIER_SIDES) &&
        isInteger(region.forest_tile_count, 0, 12) &&
        isInteger(region.forest_tile_wood, 1, 0xffff_ffff),
    )
  );
}

function isMap(value: unknown): value is MapRules {
  return (
    isObject(value) &&
    Array.isArray(value.gates) &&
    value.gates.length > 0 &&
    new Set(value.gates).size === value.gates.length &&
    value.gates.every((edge) => isOneOf(edge, MAP_EDGES)) &&
    Array.isArray(value.landmarks) &&
    value.landmarks.length <= 64 &&
    value.landmarks.every(
      (cell) =>
        Array.isArray(cell) && cell.length === 2 && cell.every((at) => isInteger(at, 0, 20)),
    )
  );
}

function isObjectives(value: unknown): value is ObjectiveRules[] {
  return (
    Array.isArray(value) &&
    value.length <= 3 &&
    value.every(
      (objective) =>
        isObject(objective) &&
        isOneOf(objective.kind, OBJECTIVE_KINDS) &&
        isInteger(objective.target, 0, 0xffff_ffff),
    )
  );
}

export function isScenarioOptions(value: unknown): value is ScenarioOptions {
  if (!isObject(value)) return false;
  const { raiders, roster, waves } = value;
  return (
    typeof value.id === "string" &&
    isOneOf(value.starting_supplies, ["lean", "standard", "rich"] as const) &&
    isOneOf(value.forest_density, ["sparse", "standard", "dense"] as const) &&
    isOneOf(value.forest_regrowth, ["slow", "standard", "fast"] as const) &&
    isOneOf(value.sawmill_throughput, ["slow", "standard", "fast"] as const) &&
    value.raid_size === "standard" &&
    value.raider_strength === "standard" &&
    isOneOf(value.day_length, ["short", "standard", "long"] as const) &&
    isOneOf(value.raid_timing, ["standard", "manual"] as const) &&
    isOneOf(value.raid_economy, ["standard", "continuous"] as const) &&
    isWorldRules(value.world) &&
    Array.isArray(roster) &&
    roster.length > 0 &&
    roster.every((buildable) => isOneOf(buildable, BUILDABLES)) &&
    isFrontier(value.frontier) &&
    isMap(value.map) &&
    isObjectives(value.objectives) &&
    isObject(raiders) &&
    RAIDER_ARCHETYPES.every((archetype) => isRaiderRules(raiders[archetype])) &&
    Array.isArray(waves) &&
    waves.length >= 1 &&
    waves.length <= 64 &&
    waves.every(isWave) &&
    isTowerRules(value.towers)
  );
}
