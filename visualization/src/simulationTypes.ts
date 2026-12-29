/** Shape and behavior version of the WASM boundary; must equal `CONTRACT_VERSION` in the Rust adapter. */
export const CONTRACT_VERSION = 19;

import type {
  ArmorClass,
  Buildable,
  DamageEffectiveness,
  FrontierSide,
  ObjectiveKind,
  ObjectiveRules,
  RaiderArchetype,
  TowerArchetype,
} from "./scenarioOptions";

export type { Buildable, ObjectiveKind, RaiderArchetype, TowerArchetype };

export type CellView = {
  x: number;
  z: number;
};

export type ResourceKind = "wood";
/** When people repair a building, compared with their other work. */
export type RepairPriority = "high" | "normal" | "low";
export type PersonState =
  | "idle_at_town_hall"
  | "to_forest"
  | "harvesting_forest"
  | "to_sawmill"
  | "to_sawmill_pickup"
  | "to_storage"
  | "to_construction_storage"
  | "to_construction_site"
  | "to_town_hall"
  | "to_shelter"
  | "sheltered"
  | "to_loot"
  | "to_repair_storage"
  | "to_repair_site"
  | "repairing"
  | "to_supply_storage"
  | "to_supply_site"
  | "to_workshop"
  | "crafting"
  | "to_ammunition_pickup"
  | "to_ammunition_delivery"
  | "to_post"
  | "at_post";
export type EntityKind =
  | "town_hall"
  | "tower"
  | "sawmill"
  | "storage_house"
  | "house"
  | "forest"
  | "road"
  | "gate"
  | "workshop"
  | "outpost"
  | "rock"
  | "person"
  | "raider"
  | "projectile"
  | "loot";

export type EntityView = {
  id: number;
  kind: EntityKind;
  x_milli: number;
  z_milli: number;
  cell: CellView;
  health: number;
  max_health: number;
  attack_damage: number;
  attack_range_milli: number;
  tower_archetype: TowerArchetype | null;
  tower_level: number;
  upgrade_cost: number | null;
  raider_archetype: RaiderArchetype | null;
  raider_escaping: boolean;
  projectile_target: number | null;
  stored_wood: number;
  wood_capacity: number;
  production_resource: ResourceKind | null;
  production_amount: number;
  production_interval_ticks: number;
  production_progress_ticks: number;
  housing_capacity: number;
  under_construction: boolean;
  /** False for buildings and forests in land that is not secured. */
  active: boolean;
  /** Workers a tower needs, has been given, and has inside. */
  crew_needed: number;
  crew_assigned: number;
  crew_present: number;
  ammunition: number;
  ammunition_capacity: number;
  gate_open: boolean | null;
  repair_priority: RepairPriority | null;
  repair_wood_needed: number;
  person_state: PersonState | null;
  person_target_entity: number | null;
  cargo_wood: number;
  cargo_ammunition: number;
  cargo_capacity: number;
};

/** Land beyond the home map. */
export type RegionView = {
  id: number;
  side: FrontierSide;
  status: "unknown" | "discovered" | "claimed" | "lost";
  first: CellView;
  last: CellView;
  survey_ticks_remaining: number;
  explorer: number | null;
};

/** An optional goal of the scenario: a limit to keep or a mark to reach. */
export type ObjectiveView = ObjectiveRules & {
  progress: number;
  status: "open" | "achieved" | "failed";
};

export type SnapshotView = {
  contract_version: typeof CONTRACT_VERSION;
  seed: string;
  tick: number;
  wood: number;
  wood_capacity: number;
  wave: number;
  completed_waves: number;
  day_ticks_remaining: number;
  raid_rally_ticks_remaining: number;
  is_rallying: boolean;
  is_night: boolean;
  people: number;
  population_capacity: number;
  houses_unlocked: boolean;
  town_health: number;
  town_max_health: number;
  grid_width: number;
  grid_height: number;
  /** Gates that raiders come through now. */
  entrances: CellView[];
  regions: RegionView[];
  /** Raids in the scenario; zero when the game has no last raid. */
  scenario_waves: number;
  /** The last raid of the scenario was held off. Stays true whatever comes later. */
  won: boolean;
  /** The player went on after winning; raids now grow without end. */
  endless: boolean;
  objectives: ObjectiveView[];
  forest_tile_count: number;
  forest_tile_wood: number;
  forest_regrowth_amount: number;
  forest_regrowth_interval_ticks: number;
  sawmill_cost: number;
  sawmill_output: number;
  sawmill_interval_ticks: number;
  sawmill_local_wood_capacity: number;
  storage_house_cost: number;
  storage_house_wood_capacity: number;
  house_cost: number;
  house_unlock_completed_waves: number;
  house_population_capacity: number;
  road_cost: number;
  road_speed_percent: number;
  gate_cost: number;
  workshop_cost: number;
  outpost_cost: number;
  /** What the scenario lets the player build. */
  roster: Buildable[];
  person_carry_capacity: number;
  raid_rally_ticks: number;
  automatic_raids: boolean;
  pause_economy_during_raids: boolean;
  arrow_tower_cost: number;
  cannon_tower_cost: number;
  tower_catalog: {
    archetype: TowerArchetype;
    build_cost: number;
    effectiveness: DamageEffectiveness;
    ammunition_capacity: number;
    crew: number;
    splash_radius_milli: number;
    unlock_completed_waves: number;
  }[];
  /** Raider groups of the running raid or, by day, of the next one. */
  announced_raiders: { archetype: RaiderArchetype; armor: ArmorClass; count: number }[];
  max_tower_level: number;
  checksum: string;
  entities: EntityView[];
};

export type RaidDefenseCommand =
  | { type: "place_tower"; x: number; z: number; archetype: TowerArchetype }
  | { type: "place_sawmill"; x: number; z: number }
  | { type: "place_storage_house"; x: number; z: number }
  | { type: "place_house"; x: number; z: number }
  | { type: "place_road"; x: number; z: number }
  | { type: "place_gate"; x: number; z: number }
  | { type: "place_workshop"; x: number; z: number }
  | { type: "set_gate"; x: number; z: number; open: boolean }
  | { type: "upgrade_tower"; x: number; z: number }
  | { type: "explore_region"; region: number }
  | { type: "place_outpost"; x: number; z: number }
  | { type: "set_tower_crew"; x: number; z: number; crew: number }
  | { type: "set_repair_priority"; x: number; z: number; priority: RepairPriority }
  | { type: "start_wave" }
  | { type: "continue_endless" }
  | { type: "advance_tick" };

export type RaidDefenseEvent =
  | {
      type: "tower_construction_started";
      entity: number;
      cell: CellView;
      archetype: TowerArchetype;
      wood_required: number;
    }
  | {
      type: "sawmill_built";
      entity: number;
      cell: CellView;
      wood_cost: number;
    }
  | {
      type: "storage_house_built";
      entity: number;
      cell: CellView;
      wood_cost: number;
      wood_capacity: number;
    }
  | {
      type: "house_built";
      entity: number;
      cell: CellView;
      wood_cost: number;
      people_added: number;
      population_capacity: number;
    }
  | {
      type: "tower_upgraded";
      entity: number;
      archetype: TowerArchetype;
      level: number;
      wood_cost: number;
    }
  | { type: "road_built"; entity: number; cell: CellView; wood_cost: number }
  | { type: "gate_construction_started"; entity: number; cell: CellView; wood_required: number }
  | { type: "workshop_built"; entity: number; cell: CellView; wood_cost: number }
  | { type: "gate_set"; entity: number; open: boolean }
  | { type: "expedition_started"; region: number; explorer: number }
  | { type: "outpost_started"; entity: number; cell: CellView; wood_required: number }
  | { type: "tower_crew_set"; entity: number; crew: number }
  | { type: "repair_priority_set"; entity: number; priority: RepairPriority }
  | { type: "endless_started"; after_wave: number }
  | { type: "wave_started"; wave: number; raiders: number; rally_ticks: number }
  | {
      type: "tick_advanced";
      tick: number;
      shots: number;
      impacts: number;
      kills: number;
      wood_produced: number;
      wood_picked_up: number;
      wood_delivered: number;
      towers_completed: number;
      buildings_completed: number;
      wood_stolen: number;
      wood_escaped: number;
      wood_dropped: number;
      wood_recovered: number;
      wood_used_for_repairs: number;
      health_repaired: number;
      building_damage: number;
      buildings_destroyed: number;
      ammunition_made: number;
      ammunition_delivered: number;
      regions_discovered: number;
      regions_claimed: number;
      regions_lost: number;
      town_damage: number;
      completed_wave: number | null;
    };

/** Something a live step has to show, at a place in thousandths of a tile. For display only. */
export type TickCue =
  | { type: "harvest"; x_milli: number; z_milli: number }
  | { type: "impact"; archetype: TowerArchetype; x_milli: number; z_milli: number };

export type DispatchResponse = {
  contract_version: typeof CONTRACT_VERSION;
  ok: boolean;
  event: RaidDefenseEvent | null;
  error: { code: string } | null;
  /** Empty for commands; loading a game never brings back old cues. */
  cues: TickCue[];
  snapshot: SnapshotView;
};
