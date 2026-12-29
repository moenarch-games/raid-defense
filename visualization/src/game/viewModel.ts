// Pure presentation derivations over an authoritative snapshot. Nothing here decides game
// outcomes: every number and rule-driven label is read from the snapshot the Rust core produced.

import type {
  CellView,
  EntityView,
  RaidDefenseEvent,
  SnapshotView,
  TowerArchetype,
} from "../simulationTypes";

/** Browser cadence used to present tick counts as wall-clock time. */
export const TICK_INTERVAL_MS = 100;

/** Presentation-only placement intent armed by a build button. */
export type PlacementChoice =
  | { kind: "sawmill" }
  | { kind: "storage_house" }
  | { kind: "house" }
  | { kind: "tower"; archetype: TowerArchetype };

export type SettlementStatusView = {
  wood: number;
  woodCapacity: number;
  woodPercent: number;
  people: number;
  populationCapacity: number;
  hauling: number;
  cycleLabel: string;
  wave: number;
  completedWaves: number;
  raiders: number;
  forests: number;
  storageHouses: number;
  sawmills: number;
  constructionSites: number;
  towers: number;
  projectiles: number;
  townHealth: number;
  townMaxHealth: number;
  townHealthPercent: number;
  houseLockLabel: string;
  canStartWave: boolean;
  waveActionLabel: string;
};

export type BuildOption = {
  name: string;
  /** The price, or what is still missing before the building can be placed. */
  note: string;
  /** What the building is for. */
  purpose: string;
  available: boolean;
};

export type BuildOptionsView = {
  sawmill: BuildOption;
  storageHouse: BuildOption;
  house: BuildOption;
  arrowTower: BuildOption;
  cannonTower: BuildOption;
};

export type TowerUpgradeView = { label: string; note: string; available: boolean };

/** One line over the battlefield: what happens now, or what to do next. */
export type GameNotice = {
  tone: "next" | "warning" | "raid";
  text: string;
  /** The part that changes every second. Shown, but not read out by screen readers. */
  live: string | null;
};

export type GameOutcome = "defeat" | "victory";

const BUILDING_KINDS = new Set(["tower", "sawmill", "storage_house", "house", "forest"]);

export function towerName(archetype: TowerArchetype) {
  return archetype === "arrow" ? "Arrow tower" : "Cannon tower";
}

export function placementName(placement: PlacementChoice) {
  if (placement.kind === "tower") return towerName(placement.archetype);
  if (placement.kind === "storage_house") return "Storage house";
  if (placement.kind === "house") return "House";
  return "Sawmill";
}

/** What each building is for, shown when it is chosen. */
export function placementPurpose(placement: PlacementChoice) {
  if (placement.kind === "tower") {
    return placement.archetype === "arrow"
      ? "Shoots fast at raiders close by."
      : "Shoots slowly, hits hard and reaches farther.";
  }
  if (placement.kind === "storage_house") return "Adds room for stored wood. Raiders steal from it.";
  if (placement.kind === "house") return "Brings more workers.";
  return "Workers bring wood here from the forests, then carry it into storage.";
}

export function formatCycleTimer(ticks: number) {
  const totalSeconds = Math.ceil((ticks * TICK_INTERVAL_MS) / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function clampPercent(value: number, max: number) {
  return Math.max(0, Math.min(100, (value / max) * 100));
}

export function clampCellCoordinate(value: number, size: number) {
  return Math.max(0, Math.min(size - 1, value));
}

/** The building or resource node occupying the selected cell, if any. */
export function findSelectedBuilding(
  snapshot: SnapshotView,
  cell: CellView | null,
): EntityView | undefined {
  if (!cell) return undefined;
  return snapshot.entities.find(
    (entity) =>
      BUILDING_KINDS.has(entity.kind) && entity.cell.x === cell.x && entity.cell.z === cell.z,
  );
}

function countInside(snapshot: SnapshotView, building: EntityView) {
  return snapshot.entities.filter(
    (entity) => entity.person_state === "sheltered" && entity.person_target_entity === building.id,
  ).length;
}

export function describeSelection(
  snapshot: SnapshotView,
  cell: CellView | null,
  placement: PlacementChoice | null,
) {
  if (placement) return `Placing ${placementName(placement)} · choose a tile on the battlefield`;
  const building = findSelectedBuilding(snapshot, cell);
  switch (building?.kind) {
    case "tower":
      if (building.tower_archetype) {
        return building.tower_level === 0
          ? `${towerName(building.tower_archetype)} construction · ${building.stored_wood}/${building.wood_capacity} wood delivered`
          : `${towerName(building.tower_archetype)} · level ${building.tower_level} · ${building.attack_damage} damage`;
      }
      break;
    case "sawmill":
      return `Sawmill · gathered wood waiting ${building.stored_wood}/${building.wood_capacity}`;
    case "storage_house":
      return `Storage house · ${building.stored_wood}/${building.wood_capacity} wood`;
    case "forest":
      return `Forest · ${building.stored_wood}/${building.wood_capacity} wood · grows back after it is used up`;
    case "house":
      return `House · +${building.housing_capacity} population capacity · ${countInside(snapshot, building)} inside`;
  }
  return cell ? "Empty tile" : "No tile selected";
}

export function deriveSettlementStatus(snapshot: SnapshotView): SettlementStatusView {
  const count = (predicate: (entity: EntityView) => boolean) =>
    snapshot.entities.filter(predicate).length;
  const cycleLabel = snapshot.is_night
    ? `Night · Wave ${snapshot.wave}`
    : snapshot.is_rallying
      ? `Rally · ${formatCycleTimer(snapshot.raid_rally_ticks_remaining)}`
      : `Day · ${formatCycleTimer(snapshot.day_ticks_remaining)}`;

  return {
    wood: snapshot.wood,
    woodCapacity: snapshot.wood_capacity,
    woodPercent: clampPercent(snapshot.wood, snapshot.wood_capacity),
    people: snapshot.people,
    populationCapacity: snapshot.population_capacity,
    hauling: count((entity) => entity.kind === "person" && entity.cargo_wood > 0),
    cycleLabel,
    wave: snapshot.wave,
    completedWaves: snapshot.completed_waves,
    raiders: count((entity) => entity.kind === "raider"),
    forests: count((entity) => entity.kind === "forest"),
    storageHouses: count((entity) => entity.kind === "storage_house"),
    sawmills: count((entity) => entity.kind === "sawmill"),
    constructionSites: count((entity) => entity.kind === "tower" && entity.tower_level === 0),
    towers: count((entity) => entity.kind === "tower" && entity.tower_level > 0),
    projectiles: count((entity) => entity.kind === "projectile"),
    townHealth: snapshot.town_health,
    townMaxHealth: snapshot.town_max_health,
    townHealthPercent: clampPercent(snapshot.town_health, snapshot.town_max_health),
    houseLockLabel: snapshot.houses_unlocked
      ? "Houses unlocked"
      : `Houses unlock after ${snapshot.house_unlock_completed_waves} completed waves (${snapshot.completed_waves}/${snapshot.house_unlock_completed_waves})`,
    canStartWave: !snapshot.is_night && !snapshot.is_rallying && snapshot.town_health > 0,
    waveActionLabel: snapshot.is_rallying
      ? `Raid in ${formatCycleTimer(snapshot.raid_rally_ticks_remaining)}`
      : snapshot.is_night
        ? "Raid under way"
        : "Start raid now",
  };
}

/** Names, prices and affordability of the build buttons, read from snapshot costs and storage. */
export function deriveBuildOptions(snapshot: SnapshotView): BuildOptionsView {
  const standing = snapshot.town_health > 0;
  const option = (placement: PlacementChoice, name: string, cost: number): BuildOption => ({
    name,
    note: snapshot.wood >= cost ? `${cost} wood` : `${cost} wood · ${cost - snapshot.wood} short`,
    purpose: placementPurpose(placement),
    available: standing && snapshot.wood >= cost,
  });
  const house = option({ kind: "house" }, "House", snapshot.house_cost);
  return {
    sawmill: option({ kind: "sawmill" }, "Sawmill", snapshot.sawmill_cost),
    storageHouse: option({ kind: "storage_house" }, "Storage house", snapshot.storage_house_cost),
    house: snapshot.houses_unlocked
      ? house
      : {
          ...house,
          note: `unlocks after ${snapshot.house_unlock_completed_waves} waves`,
          available: false,
        },
    arrowTower: option({ kind: "tower", archetype: "arrow" }, "Arrow tower", snapshot.arrow_tower_cost),
    cannonTower: option({ kind: "tower", archetype: "cannon" }, "Cannon tower", snapshot.cannon_tower_cost),
  };
}

/** Upgrade affordance for the tower on the selected cell. */
export function deriveTowerUpgrade(snapshot: SnapshotView, cell: CellView | null): TowerUpgradeView {
  const building = findSelectedBuilding(snapshot, cell);
  if (building?.kind !== "tower") {
    return { label: "Upgrade", note: "select a tower", available: false };
  }
  if (building.tower_level === 0) {
    return { label: "Upgrade", note: "waiting for wood", available: false };
  }
  const cost = building.upgrade_cost;
  if (cost === null) return { label: "Upgrade", note: "highest level", available: false };
  return {
    label: "Upgrade",
    note: snapshot.wood >= cost ? `${cost} wood` : `${cost} wood · ${cost - snapshot.wood} short`,
    available: snapshot.wood >= cost && snapshot.town_health > 0,
  };
}

/** How the run ended, or null while it is still going. */
export function deriveOutcome(snapshot: SnapshotView, waveCount: number | null): GameOutcome | null {
  if (snapshot.town_health === 0) return "defeat";
  return waveCount !== null && snapshot.completed_waves >= waveCount ? "victory" : null;
}

/** Remaining day time at which the coming raid is announced over the battlefield. */
const RAID_WARNING_TICKS = 150;

/** The most urgent thing to tell the player: a raid, a stalled settlement, or a first step. */
export function deriveNotice(snapshot: SnapshotView, waveCount: number | null): GameNotice | null {
  if (deriveOutcome(snapshot, waveCount) !== null) return null;
  const count = (predicate: (entity: EntityView) => boolean) =>
    snapshot.entities.filter(predicate).length;
  const raidName = (wave: number) => (waveCount === null ? `Raid ${wave}` : `Raid ${wave} of ${waveCount}`);

  if (snapshot.is_rallying) {
    return {
      tone: "raid",
      text: `${raidName(snapshot.wave + 1)} is coming. Workers take shelter.`,
      live: formatCycleTimer(snapshot.raid_rally_ticks_remaining),
    };
  }
  if (snapshot.is_night) {
    const raiders = count((entity) => entity.kind === "raider");
    return {
      tone: "raid",
      text: snapshot.pause_economy_during_raids
        ? `${raidName(snapshot.wave)}. Work stops until it is over.`
        : `${raidName(snapshot.wave)}.`,
      live: `${raiders} raider${raiders === 1 ? "" : "s"} on the field`,
    };
  }
  if (snapshot.automatic_raids && snapshot.day_ticks_remaining <= RAID_WARNING_TICKS) {
    return {
      tone: "warning",
      text: `${raidName(snapshot.wave + 1)} comes soon, through the gates at the edges.`,
      live: formatCycleTimer(snapshot.day_ticks_remaining),
    };
  }

  const sites = count((entity) => entity.kind === "tower" && entity.tower_level === 0);
  const towers = count((entity) => entity.kind === "tower" && entity.tower_level > 0);
  if (snapshot.wood >= snapshot.wood_capacity) {
    return {
      tone: "warning",
      text: "Storage is full. Workers can only unload at towers under construction. Spend wood or build a Storage house.",
      live: null,
    };
  }
  if (sites > 0 && snapshot.wood === 0) {
    return {
      tone: "warning",
      text: "A tower is waiting for wood, but storage is empty.",
      live: null,
    };
  }

  if (snapshot.completed_waves > 0) return null;
  if (count((entity) => entity.kind === "sawmill") === 0) {
    return { tone: "next", text: "First step: build a Sawmill near trees. It is your source of wood.", live: null };
  }
  if (towers === 0) {
    return {
      tone: "next",
      text:
        sites > 0
          ? "Workers carry wood to the tower. It shoots once it is finished."
          : "Next step: build an Arrow tower between a gate and the Town Hall.",
      live: null,
    };
  }
  return {
    tone: "next",
    text: "Raiders steal stored wood first. When none is left, they attack the Town Hall.",
    live: null,
  };
}

/** Whether a simulation step produced something the player should hear about. */
export function isConsequentialTick(event: RaidDefenseEvent | null) {
  return (
    event?.type === "tick_advanced" &&
    (event.wood_produced > 0 ||
      event.wood_delivered > 0 ||
      event.towers_completed > 0 ||
      event.wood_stolen > 0 ||
      event.kills > 0 ||
      event.town_damage > 0 ||
      event.completed_wave !== null)
  );
}

export function describeEvent(event: RaidDefenseEvent | null) {
  if (!event) {
    return "Done.";
  }

  switch (event.type) {
    case "tower_construction_started":
      return `${towerName(event.archetype)} construction started at ${event.cell.x}, ${event.cell.z}. Workers must haul ${event.wood_required} wood to the site.`;
    case "sawmill_built":
      return `Sawmill built at ${event.cell.x}, ${event.cell.z}. People now gather wood from forests, carry it to the sawmill, then haul the mill stock into settlement storage.`;
    case "storage_house_built":
      return `Storage house built at ${event.cell.x}, ${event.cell.z} with capacity for ${event.wood_capacity} wood.`;
    case "house_built":
      return `House built at ${event.cell.x}, ${event.cell.z}. ${event.people_added} people arrived; capacity is now ${event.population_capacity}.`;
    case "tower_upgraded":
      return `${towerName(event.archetype)} upgraded to level ${event.level} for ${event.wood_cost} wood.`;
    case "wave_started":
      return `Raid ${event.wave} called. Workers have ${formatCycleTimer(event.rally_ticks)} to finish carrying wood and take shelter before raiders enter.`;
    case "tick_advanced": {
      const consequences = [
        event.wood_produced > 0 ? `${event.wood_produced} wood gathered from forests` : null,
        event.wood_delivered > 0 ? `${event.wood_delivered} wood delivered` : null,
        event.towers_completed > 0
          ? `${event.towers_completed} tower${event.towers_completed === 1 ? "" : "s"} completed`
          : null,
        event.wood_stolen > 0 ? `${event.wood_stolen} wood stolen` : null,
        event.kills > 0 ? `${event.kills} kill${event.kills === 1 ? "" : "s"}` : null,
        event.town_damage > 0 ? `${event.town_damage} Town Hall damage` : null,
        event.completed_wave !== null ? `raid ${event.completed_wave} is over` : null,
      ].filter(Boolean);
      return consequences.length > 0
        ? `${consequences.join(" · ")}.`
        : "Nothing new.";
    }
  }
}

export function describeError(code: string) {
  const labels: Record<string, string> = {
    out_of_bounds: "That tile is outside the map.",
    cell_occupied: "That tile is taken by a forest, a building or someone walking on it.",
    protected_cell: "That tile is reserved for the Town Hall or a gate.",
    path_blocked: "That building would close the last way through for raiders or workers. Leave a gap.",
    insufficient_wood: "There is not enough stored wood for that.",
    no_forest_in_range: "Workers cannot reach a forest with wood from there.",
    house_locked: "Houses are still locked. They unlock after more raids.",
    no_tower: "There is no finished tower on that tile.",
    max_tower_level: "That tower already has the highest level.",
    raiders_still_active: "Finish the current raid or rally before starting another one.",
    game_over: "The Town Hall has fallen.",
    invalid_command_json: "That did not work.",
    scenario_complete: "That was the last raid of this scenario.",
  };
  return labels[code] ?? `That did not work (${code}).`;
}
