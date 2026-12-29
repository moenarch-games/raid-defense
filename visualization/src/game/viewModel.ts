// Pure presentation derivations over an authoritative snapshot. Nothing here decides game
// outcomes: every number and rule-driven label is read from the snapshot the Rust core produced.
// Texts are returned as messages (a translation key with values), never as finished sentences.

import type {
  Buildable,
  CellView,
  EntityView,
  ObjectiveView,
  RaidDefenseCommand,
  RaidDefenseEvent,
  RegionView,
  RepairPriority,
  SnapshotView,
  TowerArchetype,
} from "../simulationTypes";
import { message, sequence, type Message } from "./message";

/** Browser cadence used to present tick counts as wall-clock time. */
export const TICK_INTERVAL_MS = 100;

/** Presentation-only placement intent armed by a build button. */
export type PlacementChoice =
  | { kind: "sawmill" }
  | { kind: "storage_house" }
  | { kind: "house" }
  | { kind: "road" }
  | { kind: "gate" }
  | { kind: "workshop" }
  | { kind: "outpost" }
  | { kind: "tower"; archetype: TowerArchetype };

export type SettlementStatusView = {
  wood: number;
  woodCapacity: number;
  woodPercent: number;
  people: number;
  populationCapacity: number;
  /** People with a standing duty, who do no other work. */
  onDuty: number;
  hauling: number;
  cycleLabel: Message;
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
  houseLockLabel: Message;
  canStartWave: boolean;
  waveActionLabel: Message;
  /** What the raid button does: after a victory it goes on with endless raids. */
  waveCommand: RaidDefenseCommand;
};

export type BuildOption = {
  placement: PlacementChoice;
  name: Message;
  /** The price, or what is still missing before the building can be placed. */
  note: Message;
  /** What the building is for. */
  purpose: Message;
  available: boolean;
  testId: string;
};

/** Something the player can do with the selected tile. */
export type TileAction = {
  id: string;
  label: Message;
  note: Message;
  available: boolean;
  command: RaidDefenseCommand | null;
  testId: string;
};

/** One line over the battlefield: what happens now, or what to do next. */
export type GameNotice = {
  tone: "next" | "warning" | "raid";
  text: Message;
  /** The part that changes every second. Shown, but not read out by screen readers. */
  live: Message | null;
};

/** A run that went on after its victory can only end with `endlessOver`, which is no defeat. */
export type GameOutcome = "defeat" | "victory" | "endlessOver";

const BUILDING_KINDS = new Set([
  "tower",
  "sawmill",
  "storage_house",
  "house",
  "forest",
  "road",
  "gate",
  "workshop",
  "outpost",
  "rock",
]);

export function towerName(archetype: TowerArchetype) {
  return message(`play.building.${archetype}.name`);
}

export function samePlacement(a: PlacementChoice | null, b: PlacementChoice) {
  return (
    a?.kind === b.kind &&
    (a.kind !== "tower" || b.kind !== "tower" || a.archetype === b.archetype)
  );
}

function placementId(placement: PlacementChoice): Buildable {
  return placement.kind === "tower" ? placement.archetype : placement.kind;
}

export function placementName(placement: PlacementChoice) {
  return message(`play.building.${placementId(placement)}.name`);
}

/** What each building is for, shown when it is chosen. */
export function placementPurpose(placement: PlacementChoice) {
  return message(`play.building.${placementId(placement)}.purpose`);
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

export function townHall(snapshot: SnapshotView): EntityView | undefined {
  return snapshot.entities.find((entity) => entity.kind === "town_hall");
}

/** The Town Hall covers its own cell and the eight around it. */
export function isTownCell(cell: CellView, town: CellView) {
  return Math.abs(cell.x - town.x) <= 1 && Math.abs(cell.z - town.z) <= 1;
}

/** The frontier region a cell belongs to, or undefined on the home map. */
export function regionAt(snapshot: SnapshotView, cell: CellView): RegionView | undefined {
  return snapshot.regions.find(
    ({ first, last }) =>
      cell.x >= first.x && cell.x <= last.x && cell.z >= first.z && cell.z <= last.z,
  );
}

/** What stands on the selected cell: a building, a resource node or dropped loot. */
export function findSelectedBuilding(
  snapshot: SnapshotView,
  cell: CellView | null,
): EntityView | undefined {
  if (!cell) return undefined;
  const town = townHall(snapshot);
  if (town && isTownCell(cell, town.cell)) return town;
  const here = snapshot.entities.filter(
    (entity) => entity.cell.x === cell.x && entity.cell.z === cell.z,
  );
  return (
    here.find((entity) => BUILDING_KINDS.has(entity.kind)) ??
    here.find((entity) => entity.kind === "loot")
  );
}

/** Whether a tower that needs a crew has one. */
function crew(building: EntityView): Message[] {
  if (building.crew_needed === 0) return [];
  const state =
    building.crew_present >= building.crew_needed
      ? "ready"
      : building.crew_assigned >= building.crew_needed
        ? "onTheWay"
        : "missing";
  return [
    message(`play.crew.${state}`, {
      present: building.crew_present,
      assigned: building.crew_assigned,
      needed: building.crew_needed,
    }),
  ];
}

/** The ammunition a tower holds; nothing for towers that need none. */
function magazine(building: EntityView): Message[] {
  if (building.ammunition_capacity === 0) return [];
  return [
    message(building.ammunition === 0 ? "play.tile.magazineEmpty" : "play.tile.magazine", {
      stored: building.ammunition,
      capacity: building.ammunition_capacity,
    }),
  ];
}

/** How well a tower type copes with each armor class, from the active rules. */
function towerCounter(snapshot: SnapshotView, archetype: TowerArchetype) {
  const rules = snapshot.tower_catalog.find((tower) => tower.archetype === archetype);
  return rules
    ? [
        message("play.armor.counter", {
          light: rules.effectiveness.light_percent,
          armored: rules.effectiveness.armored_percent,
          heavy: rules.effectiveness.heavy_percent,
        }),
      ]
    : [];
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
): Message {
  if (placement) return message("play.tile.placing", { building: placementName(placement) });
  const building = findSelectedBuilding(snapshot, cell);
  if (!cell) return message("play.tile.none");
  const region = regionAt(snapshot, cell);
  if (region?.status === "unknown") {
    return message(region.explorer === null ? "play.region.unknown" : "play.region.surveying");
  }
  const land = region && region.status !== "claimed" ? [message(`play.region.${region.status}`)] : [];
  if (!building) return sequence([message("play.tile.empty"), ...land]);
  const idle = building.active ? [] : [message("play.region.idle")];
  return sequence([
    describeBuilding(snapshot, building),
    ...describeDamage(snapshot, building),
    ...idle,
    ...land,
  ]);
}

/** Health and repair of a damaged building; nothing for a whole one. */
function describeDamage(snapshot: SnapshotView, building: EntityView): Message[] {
  if (building.repair_wood_needed === 0) return [];
  const at = snapshot.entities.filter((entity) => entity.person_target_entity === building.id);
  const progress = at.some((entity) => entity.person_state === "repairing")
    ? "working"
    : at.some((entity) => entity.person_state?.startsWith("to_repair"))
      ? "onTheWay"
      : snapshot.is_night || snapshot.is_rallying
        ? "afterRaid"
        : snapshot.wood === 0
          ? "noWood"
          : "waiting";
  return [
    message("play.repair.health", { health: building.health, max: building.max_health }),
    message(`play.repair.${progress}`, { wood: building.repair_wood_needed }),
  ];
}

function describeBuilding(snapshot: SnapshotView, building: EntityView): Message {
  const stock = { stored: building.stored_wood, capacity: building.wood_capacity };
  switch (building.kind) {
    case "town_hall":
      return message("play.tile.townHall", { ...stock, health: building.health, max: building.max_health });
    case "tower":
      if (building.tower_archetype) {
        const tower = towerName(building.tower_archetype);
        return building.tower_level === 0
          ? message("play.tile.towerSite", { tower, ...stock })
          : sequence([
              message("play.tile.tower", {
                tower,
                level: building.tower_level,
                damage: building.attack_damage,
              }),
              ...magazine(building),
              ...crew(building),
              ...towerCounter(snapshot, building.tower_archetype),
            ]);
      }
      break;
    case "sawmill":
      return message("play.tile.sawmill", stock);
    case "storage_house":
      return message("play.tile.storageHouse", stock);
    case "forest":
      return message("play.tile.forest", stock);
    case "rock":
      return message("play.tile.rock");
    case "road":
      return message("play.tile.road", { percent: snapshot.road_speed_percent });
    case "gate":
      return building.under_construction
        ? message("play.tile.gateSite", stock)
        : message(building.gate_open ? "play.tile.gateOpen" : "play.tile.gateClosed");
    case "workshop":
      return message("play.tile.workshop", {
        ...stock,
        ammunition: building.ammunition,
        ammunitionCapacity: building.ammunition_capacity,
      });
    case "outpost":
      return message(building.under_construction ? "play.tile.outpostSite" : "play.tile.outpost", stock);
    case "loot":
      return message("play.tile.loot", stock);
    case "house":
      return message("play.tile.house", {
        capacity: building.housing_capacity,
        inside: countInside(snapshot, building),
      });
  }
  return message("play.tile.empty");
}

export function deriveSettlementStatus(snapshot: SnapshotView): SettlementStatusView {
  const count = (predicate: (entity: EntityView) => boolean) =>
    snapshot.entities.filter(predicate).length;
  const rallyTime = formatCycleTimer(snapshot.raid_rally_ticks_remaining);
  const finished = deriveOutcome(snapshot) === "victory";
  const cycleLabel = finished
    ? message("play.cycle.won")
    : snapshot.is_night
    ? message("play.cycle.night", { wave: snapshot.wave })
    : snapshot.is_rallying
      ? message("play.cycle.rally", { time: rallyTime })
      : message("play.cycle.day", { time: formatCycleTimer(snapshot.day_ticks_remaining) });

  return {
    wood: snapshot.wood,
    woodCapacity: snapshot.wood_capacity,
    woodPercent: clampPercent(snapshot.wood, snapshot.wood_capacity),
    people: snapshot.people,
    populationCapacity: snapshot.population_capacity,
    onDuty: count((entity) => entity.person_state === "to_post" || entity.person_state === "at_post"),
    hauling: count((entity) => entity.kind === "person" && entity.cargo_wood > 0),
    cycleLabel,
    wave: snapshot.wave,
    completedWaves: snapshot.completed_waves,
    raiders: count((entity) => entity.kind === "raider"),
    forests: count(
      (entity) =>
        entity.kind === "forest" && regionAt(snapshot, entity.cell)?.status !== "unknown",
    ),
    storageHouses: count((entity) => entity.kind === "storage_house"),
    sawmills: count((entity) => entity.kind === "sawmill"),
    constructionSites: count((entity) => entity.under_construction),
    towers: count((entity) => entity.kind === "tower" && entity.tower_level > 0),
    projectiles: count((entity) => entity.kind === "projectile"),
    townHealth: snapshot.town_health,
    townMaxHealth: snapshot.town_max_health,
    townHealthPercent: clampPercent(snapshot.town_health, snapshot.town_max_health),
    houseLockLabel: snapshot.houses_unlocked
      ? message("play.houses.unlocked")
      : message("play.houses.locked", {
          needed: snapshot.house_unlock_completed_waves,
          completed: snapshot.completed_waves,
        }),
    canStartWave: !snapshot.is_night && !snapshot.is_rallying && snapshot.town_health > 0,
    waveActionLabel: snapshot.is_rallying
      ? message("play.wave.rallying", { time: rallyTime })
      : message(
          finished
            ? "play.wave.endless"
            : snapshot.is_night
              ? "play.wave.running"
              : "play.wave.start",
        ),
    waveCommand: { type: finished ? "continue_endless" : "start_wave" },
  };
}

function priceNote(snapshot: SnapshotView, cost: number) {
  return snapshot.wood >= cost
    ? message("play.price.wood", { cost })
    : message("play.price.short", { cost, short: cost - snapshot.wood });
}

/** Names, prices and affordability of the build buttons, read from snapshot costs and storage. */
export function deriveBuildOptions(snapshot: SnapshotView): BuildOption[] {
  const standing = snapshot.town_health > 0;
  const option = (
    placement: PlacementChoice,
    cost: number,
    testId: string,
    locked: Message | null = null,
  ): BuildOption => ({
    placement,
    name: placementName(placement),
    note: locked ?? priceNote(snapshot, cost),
    purpose: sequence(
      [
        placementPurpose(placement),
        ...(placement.kind === "tower" ? towerCounter(snapshot, placement.archetype) : []),
      ],
      " ",
    ),
    available: standing && locked === null && snapshot.wood >= cost,
    testId,
  });
  const costs = {
    sawmill: snapshot.sawmill_cost,
    storage_house: snapshot.storage_house_cost,
    house: snapshot.house_cost,
    road: snapshot.road_cost,
    gate: snapshot.gate_cost,
    workshop: snapshot.workshop_cost,
    outpost: snapshot.outpost_cost,
  };
  const unlock = (waves: number) =>
    snapshot.completed_waves >= waves ? null : message("play.price.unlocksAfter", { count: waves });
  const buildings = (Object.keys(costs) as (keyof typeof costs)[]).map((kind) =>
    option(
      { kind },
      costs[kind],
      `build-${kind.replace("_", "-")}`,
      kind === "house" ? unlock(snapshot.house_unlock_completed_waves) : null,
    ),
  );
  const towers = snapshot.tower_catalog.map((tower) =>
    option(
      { kind: "tower", archetype: tower.archetype },
      tower.build_cost,
      `build-${tower.archetype}-tower`,
      unlock(tower.unlock_completed_waves),
    ),
  );
  return [...buildings, ...towers].filter((candidate) =>
    snapshot.roster.includes(placementId(candidate.placement)),
  );
}

function deriveTowerUpgrade(snapshot: SnapshotView, cell: CellView | null): TileAction {
  const action = (note: Message, available = false): TileAction => ({
    id: "upgrade",
    label: message("play.upgrade.label"),
    note,
    available,
    command: cell && available ? { type: "upgrade_tower", x: cell.x, z: cell.z } : null,
    testId: "upgrade-tower",
  });
  const building = findSelectedBuilding(snapshot, cell);
  if (building?.kind !== "tower") return action(message("play.upgrade.selectTower"));
  if (building.tower_level === 0) return action(message("play.upgrade.waiting"));
  const cost = building.upgrade_cost;
  if (cost === null) return action(message("play.upgrade.highest"));
  return action(priceNote(snapshot, cost), snapshot.wood >= cost && snapshot.town_health > 0);
}

const NEXT_PRIORITY: Record<RepairPriority, RepairPriority> = {
  normal: "high",
  high: "low",
  low: "normal",
};

/** Lets the player move a building up or down in the order of repairs. */
function deriveRepairPriority(snapshot: SnapshotView, cell: CellView | null): TileAction[] {
  const building = findSelectedBuilding(snapshot, cell);
  if (!cell || !building?.repair_priority) return [];
  return [
    {
      id: "repair",
      label: message("play.repair.label"),
      note: message(`play.repair.priority.${building.repair_priority}`),
      available: snapshot.town_health > 0,
      command: {
        type: "set_repair_priority",
        x: cell.x,
        z: cell.z,
        priority: NEXT_PRIORITY[building.repair_priority],
      },
      testId: "repair-priority",
    },
  ];
}

/** Opening or closing the selected gate; the core refuses it while a raid runs. */
function deriveGate(snapshot: SnapshotView, cell: CellView | null): TileAction[] {
  const building = findSelectedBuilding(snapshot, cell);
  if (!cell || building?.kind !== "gate" || building.under_construction) return [];
  const open = building.gate_open === true;
  return [
    {
      id: "gate",
      label: message(open ? "play.gate.close" : "play.gate.open"),
      note: message(snapshot.is_night ? "play.gate.locked" : open ? "play.gate.isOpen" : "play.gate.isClosed"),
      available: snapshot.town_health > 0 && !snapshot.is_night,
      command: { type: "set_gate", x: cell.x, z: cell.z, open: !open },
      testId: "toggle-gate",
    },
  ];
}

/** Sends a crew to the selected tower or calls it back. */
function deriveCrew(snapshot: SnapshotView, cell: CellView | null): TileAction[] {
  const building = findSelectedBuilding(snapshot, cell);
  if (!cell || !building || building.crew_needed === 0 || building.under_construction) return [];
  const release = building.crew_assigned >= building.crew_needed;
  return [
    {
      id: "crew",
      label: message(release ? "play.crew.release" : "play.crew.assign"),
      note: message("play.crew.count", {
        assigned: building.crew_assigned,
        needed: building.crew_needed,
      }),
      available: snapshot.town_health > 0 && !snapshot.is_night,
      command: {
        type: "set_tower_crew",
        x: cell.x,
        z: cell.z,
        crew: release ? 0 : building.crew_needed,
      },
      testId: "tower-crew",
    },
  ];
}

/** Sends a worker to survey the unknown region the selected tile lies in. */
function deriveExploration(snapshot: SnapshotView, cell: CellView | null): TileAction[] {
  const region = cell ? regionAt(snapshot, cell) : undefined;
  if (region?.status !== "unknown") return [];
  const quiet = !snapshot.is_night && !snapshot.is_rallying;
  return [
    {
      id: "explore",
      label: message("play.region.explore"),
      note: message(
        region.explorer !== null
          ? "play.region.onTheWay"
          : quiet
            ? "play.region.oneWorker"
            : "play.region.afterRaid",
      ),
      available: snapshot.town_health > 0 && quiet && region.explorer === null,
      command: { type: "explore_region", region: region.id },
      testId: "explore-region",
    },
  ];
}

/** What can be done with the selected tile. Upgrading is always listed, so players learn of it. */
export function deriveTileActions(snapshot: SnapshotView, cell: CellView | null): TileAction[] {
  return [
    ...deriveExploration(snapshot, cell),
    ...deriveGate(snapshot, cell),
    ...deriveCrew(snapshot, cell),
    deriveTowerUpgrade(snapshot, cell),
    ...deriveRepairPriority(snapshot, cell),
  ];
}

/** How the run ended, or null while it is still going. */
export function deriveOutcome(snapshot: SnapshotView): GameOutcome | null {
  if (snapshot.town_health === 0) return snapshot.won ? "endlessOver" : "defeat";
  return snapshot.won && !snapshot.endless ? "victory" : null;
}

/** An optional goal in words, with how it stands. */
export function describeObjective({ kind, target, progress }: ObjectiveView) {
  return message(`play.objective.${kind}`, { target, progress });
}

/** Remaining day time at which the coming raid is announced over the battlefield. */
const RAID_WARNING_TICKS = 150;

function time(ticks: number) {
  return message("play.time", { time: formatCycleTimer(ticks) });
}

/** The most urgent thing to tell the player: a raid, a stalled settlement, or a first step. */
export function deriveNotice(snapshot: SnapshotView): GameNotice | null {
  if (deriveOutcome(snapshot) !== null) return null;
  const count = (predicate: (entity: EntityView) => boolean) =>
    snapshot.entities.filter(predicate).length;
  const raid = (wave: number) =>
    wave > snapshot.scenario_waves
      ? message("play.raid.name", { wave })
      : message("play.raid.nameOf", { wave, total: snapshot.scenario_waves });
  const raiders = sequence(
    snapshot.announced_raiders.map((group) =>
      message("play.raider.group", {
        count: group.count,
        raider: message(`play.raider.${group.archetype}`),
        armor: message(`play.armor.${group.armor}`),
      }),
    ),
    ", ",
  );
  const known = snapshot.announced_raiders.length > 0;
  const next = (key: string): GameNotice => ({ tone: "next", text: message(key), live: null });
  const warning = (key: string): GameNotice => ({ tone: "warning", text: message(key), live: null });

  if (snapshot.is_rallying) {
    return {
      tone: "raid",
      text: message(known ? "play.notice.rallyWith" : "play.notice.rally", {
        raid: raid(snapshot.wave + 1),
        raiders,
      }),
      live: time(snapshot.raid_rally_ticks_remaining),
    };
  }
  if (snapshot.is_night) {
    const thieves = count((entity) => entity.raider_escaping) > 0;
    return {
      tone: "raid",
      text: message(
        thieves
          ? "play.notice.thieves"
          : snapshot.pause_economy_during_raids
            ? "play.notice.raidWorkStops"
            : "play.notice.raid",
        { raid: raid(snapshot.wave) },
      ),
      live: message("play.notice.raidersLeft", {
        count: count((entity) => entity.kind === "raider"),
      }),
    };
  }
  if (snapshot.automatic_raids && snapshot.day_ticks_remaining <= RAID_WARNING_TICKS) {
    return {
      tone: "warning",
      text: message(known ? "play.notice.raidSoonWith" : "play.notice.raidSoon", {
        raid: raid(snapshot.wave + 1),
        raiders,
      }),
      live: time(snapshot.day_ticks_remaining),
    };
  }

  const sites = count((entity) => entity.under_construction);
  const towers = count((entity) => entity.kind === "tower" && entity.tower_level > 0);
  if (snapshot.wood >= snapshot.wood_capacity) return warning("play.notice.storageFull");
  if (sites > 0 && snapshot.wood === 0) return warning("play.notice.siteWithoutWood");

  if (snapshot.wood === 0 && snapshot.entities.some((entity) => entity.repair_wood_needed > 0)) {
    return warning("play.notice.repairWithoutWood");
  }

  const dry = snapshot.entities.some(
    (entity) => entity.kind === "tower" && entity.ammunition_capacity > 0 && entity.ammunition === 0,
  );
  if (dry) {
    return warning(
      count((entity) => entity.kind === "workshop") === 0
        ? "play.notice.noWorkshop"
        : "play.notice.noAmmunition",
    );
  }

  const outposts = snapshot.entities.filter((entity) => entity.kind === "outpost");
  const needsOutpost = snapshot.regions.find(
    (region) =>
      (region.status === "lost" || region.status === "discovered") &&
      !outposts.some((outpost) => regionAt(snapshot, outpost.cell)?.id === region.id),
  );
  if (needsOutpost) return warning(`play.notice.region_${needsOutpost.status}`);

  const unmanned = snapshot.entities.some(
    (entity) => !entity.under_construction && entity.crew_assigned < entity.crew_needed,
  );
  if (unmanned) return warning("play.notice.noCrew");

  if (snapshot.completed_waves > 0) return null;
  if (count((entity) => entity.kind === "sawmill") === 0) return next("play.notice.firstSawmill");
  if (towers === 0) return next(sites > 0 ? "play.notice.towerInWork" : "play.notice.firstTower");
  return next("play.notice.raidersWant");
}

/** Shown instead of every other notice while the player has stopped the clock. */
export const PAUSED_NOTICE: GameNotice = {
  tone: "next",
  text: message("play.notice.paused"),
  live: null,
};

/** Whether a simulation step produced something the player should hear about. */
export function isConsequentialTick(event: RaidDefenseEvent | null) {
  return event?.type === "tick_advanced" && tickConsequences(event).length > 0;
}

function tickConsequences(event: Extract<RaidDefenseEvent, { type: "tick_advanced" }>): Message[] {
  const amount = (key: string, count: number) =>
    count > 0 ? [message(`play.tick.${key}`, { count })] : [];
  return [
    ...amount("woodGathered", event.wood_produced),
    ...amount("woodDelivered", event.wood_delivered),
    ...amount("towersCompleted", event.towers_completed),
    ...amount("buildingsCompleted", event.buildings_completed),
    ...amount("ammunitionMade", event.ammunition_made),
    ...amount("ammunitionDelivered", event.ammunition_delivered),
    ...amount("regionsDiscovered", event.regions_discovered),
    ...amount("regionsClaimed", event.regions_claimed),
    ...amount("regionsLost", event.regions_lost),
    ...amount("woodStolen", event.wood_stolen),
    ...amount("woodDropped", event.wood_dropped),
    ...amount("woodEscaped", event.wood_escaped),
    ...amount("woodRecovered", event.wood_recovered),
    ...amount("kills", event.kills),
    ...amount("buildingDamage", event.building_damage),
    ...amount("buildingsDestroyed", event.buildings_destroyed),
    ...amount("healthRepaired", event.health_repaired),
    ...amount("townDamage", event.town_damage),
    ...(event.completed_wave === null
      ? []
      : [message("play.tick.raidOver", { wave: event.completed_wave })]),
  ];
}

export function describeEvent(event: RaidDefenseEvent | null): Message {
  if (!event) return message("play.event.done");

  switch (event.type) {
    case "tower_construction_started":
      return message("play.event.towerStarted", {
        tower: towerName(event.archetype),
        ...event.cell,
        wood: event.wood_required,
      });
    case "sawmill_built":
      return message("play.event.sawmillBuilt", { ...event.cell });
    case "storage_house_built":
      return message("play.event.storageHouseBuilt", {
        ...event.cell,
        capacity: event.wood_capacity,
      });
    case "house_built":
      return message("play.event.houseBuilt", {
        ...event.cell,
        people: event.people_added,
        capacity: event.population_capacity,
      });
    case "tower_upgraded":
      return message("play.event.towerUpgraded", {
        tower: towerName(event.archetype),
        level: event.level,
        wood: event.wood_cost,
      });
    case "road_built":
      return message("play.event.roadBuilt", { ...event.cell });
    case "gate_construction_started":
      return message("play.event.gateStarted", { ...event.cell, wood: event.wood_required });
    case "workshop_built":
      return message("play.event.workshopBuilt", { ...event.cell });
    case "gate_set":
      return message(event.open ? "play.event.gateOpened" : "play.event.gateClosed");
    case "expedition_started":
      return message("play.event.expeditionStarted");
    case "outpost_started":
      return message("play.event.outpostStarted", { ...event.cell, wood: event.wood_required });
    case "tower_crew_set":
      return message(event.crew === 0 ? "play.event.crewReleased" : "play.event.crewSent", {
        count: event.crew,
      });
    case "repair_priority_set":
      return message("play.event.repairPriority", {
        priority: message(`play.repair.priority.${event.priority}`),
      });
    case "endless_started":
      return message("play.event.endlessStarted");
    case "wave_started":
      return message("play.event.waveStarted", {
        wave: event.wave,
        time: formatCycleTimer(event.rally_ticks),
      });
    case "tick_advanced": {
      const consequences = tickConsequences(event);
      return consequences.length > 0
        ? message("play.event.tick", { what: sequence(consequences) })
        : message("play.event.nothing");
    }
  }
}

const KNOWN_ERRORS = new Set([
  "out_of_bounds",
  "cell_occupied",
  "protected_cell",
  "path_blocked",
  "insufficient_wood",
  "no_forest_in_range",
  "house_locked",
  "tower_locked",
  "not_in_scenario",
  "no_building",
  "no_gate",
  "gate_locked",
  "region_unknown",
  "region_not_secured",
  "not_on_frontier",
  "outpost_exists",
  "nothing_to_explore",
  "no_crew_needed",
  "crew_too_large",
  "no_free_worker",
  "raid_running",
  "gate_seals_route",
  "no_tower",
  "max_tower_level",
  "raiders_still_active",
  "game_over",
  "invalid_command_json",
  "scenario_complete",
  "nothing_to_continue",
  "paused",
]);

export function describeError(code: string): Message {
  return KNOWN_ERRORS.has(code)
    ? message(`play.error.${code}`)
    : message("play.error.unknown", { code });
}
