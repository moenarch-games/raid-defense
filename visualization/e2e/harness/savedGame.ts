import { expect, type Page } from "@playwright/test";
import type { ScenarioOptions, ScenarioWorldRules } from "../../src/scenarioOptions";
import type { RaidDefenseCommand, SnapshotView } from "../../src/simulationTypes";

/** One step of a recorded opening. A condition advances the game until it holds. */
export type OpeningStep =
  | RaidDefenseCommand
  | { advance: number }
  | { until: "night" | "day" | "built" }
  | { until: "completed_waves"; value: number }
  | { until: "wood"; value: number }
  | { until: "region"; value: SnapshotView["regions"][number]["status"] }
  | { until: "outpost_stock"; value: number };

/**
 * Plays an opening through the real engine inside the page, stores it like the game does, and
 * resumes it from the menu. Journeys that need a settlement some minutes into a game start here
 * instead of waiting in real time. Nothing is faked: resuming replays the same commands and fails
 * if the checksum differs.
 */
export async function resumeOpening(
  page: Page,
  opening: { seed: number; scenario?: Partial<ScenarioOptions>; world?: Partial<ScenarioWorldRules>; steps: OpeningStep[]; query?: string },
) {
  await page.goto(`/?screen=menu${opening.query ?? ""}`);
  await expect(page.getByTestId("start-menu")).toBeVisible();
  await page.evaluate(async ({ seed, scenario, world, steps }) => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const wasm = await load("/src/generated/raid-defense-wasm/raid_defense_wasm.js");
    const { createStandardScenarioOptions } = await load("/src/scenarioOptions.ts");
    const { createReplayRecord, summaryFromSnapshot, writeStoredReplay } = await load(
      "/src/replayStore.ts",
    );
    await wasm.default();

    const standard = createStandardScenarioOptions();
    const options = { ...standard, ...scenario };
    options.world = { ...options.world, ...world };
    const engine = wasm.create_game(seed, JSON.stringify(options));
    const replay = createReplayRecord(seed, options);
    const read = () => JSON.parse(engine.snapshot()) as SnapshotView;
    const reached = (step: Extract<OpeningStep, { until: string }>, now: SnapshotView) => {
      switch (step.until) {
        case "night":
          return now.is_night;
        case "day":
          return !now.is_night && !now.is_rallying;
        case "built":
          return !now.entities.some((entity) => entity.under_construction);
        case "completed_waves":
          return now.completed_waves >= step.value;
        case "wood":
          return now.wood >= step.value;
        case "region":
          return now.regions[0]?.status === step.value;
        case "outpost_stock":
          return now.entities.some(
            (entity) => entity.kind === "outpost" && entity.stored_wood >= step.value,
          );
      }
    };

    for (const step of steps) {
      if ("advance" in step) {
        engine.advance_ticks(step.advance);
      } else if ("until" in step) {
        for (let ticks = 0; !reached(step, read()); ticks += 1) {
          if (ticks > 20_000) throw new Error(`the opening never reached ${JSON.stringify(step)}`);
          engine.advance_ticks(1);
        }
      } else {
        const response = JSON.parse(engine.dispatch(JSON.stringify(step)));
        if (!response.ok) {
          throw new Error(`${JSON.stringify(step)} was refused: ${response.error.code}`);
        }
        replay.actions.push({
          tick: response.snapshot.tick,
          sequence: replay.actions.length,
          player_id: 0,
          command: step,
        });
      }
    }

    const last = read();
    replay.recorded_through_tick = last.tick;
    writeStoredReplay(replay, summaryFromSnapshot(replay, last));
    engine.free();
  }, opening);
  await page.reload();
  await page.getByTestId("resume-game").click();
  await expect(page.getByTestId("raid-defense-game")).toBeVisible({ timeout: 30_000 });
}

/** Select a tile through the coordinate fields. They are only visible on wide screens. */
export async function selectTile(page: Page, x: number, z: number) {
  await page.getByTestId("cell-x").fill(String(x));
  await page.getByTestId("cell-z").fill(String(z));
}
