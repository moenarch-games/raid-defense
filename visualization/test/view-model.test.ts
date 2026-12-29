import { describe, expect, test } from "bun:test";
import { createI18n } from "@moritzbrantner/i18n";
import { say, type Message, type Translate } from "../src/game/message";
import { translations } from "../src/translations";
import { entity, snapshot } from "./fixtures";

// Seam acceptance for moritzbrantner/raid-defense#22: pure view-model helpers derive selected
// building and settlement presentation from an authoritative snapshot, without React.
//
// Contract: `visualization/src/game/viewModel.ts` exports
//   findSelectedBuilding(snapshot, cell: CellView | null): EntityView | undefined
//   describeSelection(snapshot, cell: CellView | null, placement: PlacementChoice | null): Message
//   deriveSettlementStatus(snapshot): SettlementStatusView (fields asserted below; extras allowed)
// where PlacementChoice is { kind: "sawmill" | "storage_house" | "house" } |
// { kind: "tower"; archetype: "arrow" | "cannon" }. Messages are checked as English text.

const i18n = await createI18n({ fallbackLocale: "en", locale: "en", resources: translations });
const inEnglish = (value: Message | null | undefined) =>
  value ? say(i18n.t as unknown as Translate, value) : null;

const viewModel = await import("../src/game/viewModel");
const {
  findSelectedBuilding,
  describeSelection,
  deriveSettlementStatus,
  deriveBuildOptions,
  deriveTileActions,
  deriveNotice,
  deriveOutcome,
  describeObjective,
} = viewModel;

const arrowSite = entity("tower", 2, 2, {
  tower_archetype: "arrow",
  tower_level: 0,
  under_construction: true,
  stored_wood: 10,
  wood_capacity: 25,
});
const cannon = entity("tower", 7, 2, {
  tower_archetype: "cannon",
  tower_level: 2,
  attack_damage: 30,
  upgrade_cost: 40,
});
const sawmill = entity("sawmill", 4, 4, { stored_wood: 4, wood_capacity: 24 });
const storage = entity("storage_house", 3, 2, { stored_wood: 12, wood_capacity: 160 });
const forest = entity("forest", 5, 10, { stored_wood: 60, wood_capacity: 80 });
const house = entity("house", 6, 6, { housing_capacity: 2 });
const carrier = entity("person", 8, 8, { cargo_wood: 4, cargo_capacity: 4 });
const idlePerson = entity("person", 6, 6, {
  person_state: "sheltered",
  person_target_entity: house.id,
});
const raiderA = entity("raider", 0, 10);
const raiderB = entity("raider", 1, 10);
const projectile = entity("projectile", 7, 3, { tower_archetype: "cannon" });
const townHall = entity("town_hall", 10, 10);

const damagedStore = entity("storage_house", 12, 3, {
  stored_wood: 5,
  wood_capacity: 160,
  health: 70,
  max_health: 110,
  repair_priority: "normal",
  repair_wood_needed: 10,
});

const world = snapshot({
  people: 2,
  population_capacity: 4,
  entities: [
    townHall,
    arrowSite,
    cannon,
    sawmill,
    storage,
    forest,
    house,
    carrier,
    idlePerson,
    raiderA,
    raiderB,
    projectile,
  ],
});

describe("findSelectedBuilding", () => {
  test("returns the building or resource on the selected cell", () => {
    expect(findSelectedBuilding(world, { x: 7, z: 2 })).toBe(cannon);
    expect(findSelectedBuilding(world, { x: 2, z: 2 })).toBe(arrowSite);
    expect(findSelectedBuilding(world, { x: 4, z: 4 })).toBe(sawmill);
    expect(findSelectedBuilding(world, { x: 3, z: 2 })).toBe(storage);
    expect(findSelectedBuilding(world, { x: 5, z: 10 })).toBe(forest);
    expect(findSelectedBuilding(world, { x: 6, z: 6 })).toBe(house);
  });

  test("ignores empty cells, mobile units and a missing selection", () => {
    expect(findSelectedBuilding(world, null)).toBeUndefined();
    expect(findSelectedBuilding(world, { x: 12, z: 12 })).toBeUndefined();
    expect(findSelectedBuilding(world, { x: 8, z: 8 })).toBeUndefined();
    expect(findSelectedBuilding(world, { x: 0, z: 10 })).toBeUndefined();
  });
});

describe("describeSelection", () => {
  test("placement intent wins over any inspected cell", () => {
    expect(inEnglish(describeSelection(world, { x: 7, z: 2 }, { kind: "tower", archetype: "cannon" }))).toBe(
      "Placing Cannon tower · choose a tile on the battlefield",
    );
    expect(inEnglish(describeSelection(world, null, { kind: "storage_house" }))).toBe(
      "Placing Storage house · choose a tile on the battlefield",
    );
    expect(inEnglish(describeSelection(world, null, { kind: "house" }))).toBe(
      "Placing House · choose a tile on the battlefield",
    );
  });

  test("describes each inspected building from authoritative snapshot values", () => {
    expect(inEnglish(describeSelection(world, { x: 2, z: 2 }, null))).toBe(
      "Arrow tower construction · 10/25 wood delivered",
    );
    expect(inEnglish(describeSelection(world, { x: 7, z: 2 }, null))).toBe(
      "Cannon tower · level 2 · 30 damage · Damage: light 60%, armored 130%, heavy 45%.",
    );
    expect(inEnglish(describeSelection(world, { x: 4, z: 4 }, null))).toBe(
      "Sawmill · gathered wood waiting 4/24",
    );
    expect(inEnglish(describeSelection(world, { x: 3, z: 2 }, null))).toBe("Storage house · 12/160 wood");
    expect(inEnglish(describeSelection(world, { x: 5, z: 10 }, null))).toBe(
      "Forest · 60/80 wood · grows back after it is used up",
    );
    expect(inEnglish(describeSelection(world, { x: 6, z: 6 }, null))).toBe(
      "House · +2 population capacity · 1 inside",
    );
  });

  test("empty and missing selections", () => {
    expect(inEnglish(describeSelection(world, { x: 12, z: 12 }, null))).toBe("Empty tile");
    expect(inEnglish(describeSelection(world, { x: 8, z: 8 }, null))).toBe("Empty tile");
    expect(inEnglish(describeSelection(world, null, null))).toBe("No tile selected");
  });
});

describe("damage and repairs", () => {
  const at = { x: 12, z: 3 };
  const text = (overrides: Parameters<typeof snapshot>[0]) =>
    inEnglish(describeSelection(snapshot({ entities: [damagedStore], ...overrides }), at, null));

  test("says how bad the damage is and what the repair waits for", () => {
    expect(text({})).toBe(
      "Storage house · 5/160 wood · 70/110 health · needs 10 wood, waits for a free worker",
    );
    expect(text({ wood: 0 })).toContain("repair waits for 10 wood");
    expect(text({ is_night: true })).toContain("repairs go on after the raid");
    const mason = entity("person", 12, 4, {
      person_state: "repairing",
      person_target_entity: damagedStore.id,
    });
    expect(text({ entities: [damagedStore, mason] })).toContain("being repaired");
  });

  test("offers the next repair order for the selected building", () => {
    const actions = deriveTileActions(snapshot({ entities: [damagedStore] }), at);
    expect(actions.map((action) => action.id)).toEqual(["upgrade", "repair"]);
    expect(actions[1]?.command).toEqual({ type: "set_repair_priority", ...at, priority: "high" });
  });
});

describe("deriveSettlementStatus", () => {
  test("counts settlement entities and haulers from the snapshot", () => {
    expect(deriveSettlementStatus(world)).toMatchObject({
      wood: 120,
      people: 2,
      populationCapacity: 4,
      hauling: 1,
      wave: 0,
      completedWaves: 0,
      raiders: 2,
      forests: 1,
      storageHouses: 1,
      sawmills: 1,
      constructionSites: 1,
      towers: 1,
      projectiles: 1,
    });
  });

  test("formats the authoritative day, rally and night cycle", () => {
    expect(inEnglish(deriveSettlementStatus(snapshot({ day_ticks_remaining: 600 })).cycleLabel)).toBe(
      "Day · 01:00",
    );
    expect(inEnglish(deriveSettlementStatus(snapshot({ day_ticks_remaining: 7 })).cycleLabel)).toBe(
      "Day · 00:01",
    );
    expect(
      inEnglish(deriveSettlementStatus(snapshot({ is_rallying: true, raid_rally_ticks_remaining: 50 })).cycleLabel),
    ).toBe("Rally · 00:05");
    expect(inEnglish(deriveSettlementStatus(snapshot({ is_night: true, wave: 3 })).cycleLabel)).toBe(
      "Night · Wave 3",
    );
  });

  test("derives clamped Town Hall and storage meters", () => {
    const status = deriveSettlementStatus(
      snapshot({ town_health: 125, town_max_health: 250, wood: 600, wood_capacity: 500 }),
    );
    expect(status.townHealthPercent).toBe(50);
    expect(status.woodPercent).toBe(100);
    expect(deriveSettlementStatus(snapshot({ town_health: 0 })).townHealthPercent).toBe(0);
  });

  test("reports house unlock progress from authoritative completed waves", () => {
    expect(inEnglish(deriveSettlementStatus(snapshot({ completed_waves: 3 })).houseLockLabel)).toBe(
      "Houses unlock after 10 completed waves (3/10)",
    );
    expect(
      inEnglish(deriveSettlementStatus(snapshot({ house_unlock_completed_waves: 4, completed_waves: 1 })).houseLockLabel),
    ).toBe("Houses unlock after 4 completed waves (1/4)");
    expect(inEnglish(deriveSettlementStatus(snapshot({ houses_unlocked: true })).houseLockLabel)).toBe(
      "Houses unlocked",
    );
  });

  test("allows starting a raid only during a live day", () => {
    expect(deriveSettlementStatus(snapshot()).canStartWave).toBe(true);
    expect(deriveSettlementStatus(snapshot({ is_rallying: true })).canStartWave).toBe(false);
    expect(deriveSettlementStatus(snapshot({ is_night: true })).canStartWave).toBe(false);
    expect(deriveSettlementStatus(snapshot({ town_health: 0 })).canStartWave).toBe(false);
  });
});

describe("deriveBuildOptions", () => {
  test("says how much wood is missing", () => {
    const options = deriveBuildOptions(snapshot({ wood: 30, arrow_tower_cost: 25, cannon_tower_cost: 45 }));
    const offer = (testId: string) => {
      const option = options.find((candidate) => candidate.testId === testId);
      return [inEnglish(option?.note), option?.available];
    };
    expect(offer("build-arrow-tower")).toEqual(["25 wood", true]);
    expect(offer("build-cannon-tower")).toEqual(["45 wood · 15 short", false]);
  });
});

describe("deriveNotice", () => {
  const notice = (overrides: Parameters<typeof snapshot>[0]) =>
    deriveNotice(snapshot(overrides));

  test("leads a new player from the sawmill to the first tower", () => {
    expect(inEnglish(notice({})?.text)).toContain("build a Sawmill");
    expect(inEnglish(notice({ entities: [sawmill] })?.text)).toContain("build an Arrow tower");
    expect(inEnglish(notice({ entities: [sawmill, arrowSite] })?.text)).toContain("Workers carry wood");
    expect(notice({ entities: [sawmill, cannon], completed_waves: 1, wave: 1 })).toBeNull();
  });

  test("announces a raid before, during the rally and while it runs", () => {
    const soon = notice({ day_ticks_remaining: 120 });
    expect([soon?.tone, inEnglish(soon?.live)]).toEqual(["warning", "00:12"]);
    expect(notice({ day_ticks_remaining: 120, automatic_raids: false })?.tone).toBe("next");
    const rally = notice({ is_rallying: true, raid_rally_ticks_remaining: 40, wave: 2 });
    expect([rally?.tone, inEnglish(rally?.text), inEnglish(rally?.live)]).toEqual([
      "raid",
      "Raid 3 of 12 is coming. Workers take shelter.",
      "00:04",
    ]);
    expect(inEnglish(notice({ is_night: true, wave: 1, entities: [raiderA] })?.live)).toBe("1 raider on the field");
  });

  test("names the coming raiders and warns of thieves", () => {
    const announced_raiders = [
      { archetype: "basic", armor: "light", count: 4 },
      { archetype: "advanced", armor: "armored", count: 1 },
    ] as const;
    expect(
      inEnglish(notice({ day_ticks_remaining: 90, announced_raiders: [...announced_raiders] })?.text),
    ).toBe("Raid 1 of 12 comes soon: 4 × Basic raider (light), 1 × Advanced raider (armored).");
    const thief = entity("raider", 3, 3, { raider_escaping: true, cargo_wood: 15 });
    expect(inEnglish(notice({ is_night: true, wave: 1, entities: [thief] })?.text)).toContain(
      "run off with your wood",
    );
  });

  test("warns when storage is full or a tower gets no wood", () => {
    expect(inEnglish(notice({ wood: 500, wood_capacity: 500 })?.text)).toContain("Storage is full");
    expect(inEnglish(notice({ wood: 0, entities: [arrowSite] })?.text)).toContain("storage is empty");
  });
});

describe("deriveOutcome", () => {
  test("knows a fallen Town Hall and the last completed raid", () => {
    expect(deriveOutcome(snapshot({ town_health: 0 }))).toBe("defeat");
    expect(deriveOutcome(snapshot({ won: true }))).toBe("victory");
    expect(deriveOutcome(snapshot())).toBeNull();
    expect(deriveOutcome(snapshot({ won: true, endless: true }))).toBeNull();
    expect(deriveOutcome(snapshot({ won: true, endless: true, town_health: 0 }))).toBe("endlessOver");
  });

  test("the raid button goes on with endless raids after a victory", () => {
    const won = snapshot({ won: true, completed_waves: 12, wave: 12 });
    expect(deriveSettlementStatus(won).waveCommand).toEqual({ type: "continue_endless" });
    expect(inEnglish(deriveSettlementStatus(won).cycleLabel)).toBe("Scenario won");
    expect(deriveSettlementStatus({ ...won, endless: true }).waveCommand).toEqual({ type: "start_wave" });
    const rally = snapshot({ won: true, endless: true, wave: 12, is_rallying: true });
    expect(inEnglish(deriveNotice(rally)?.text)).toContain("Raid 13 is coming");
  });

  test("says how an optional goal stands", () => {
    expect(
      inEnglish(describeObjective({ kind: "lose_at_most", target: 150, progress: 30, status: "open" })),
    ).toBe("Lose at most 150 wood to raiders (30 lost)");
  });
});
