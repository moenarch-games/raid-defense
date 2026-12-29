import { expect, test, type Page } from "@playwright/test";
import { createScenarioOptions } from "../src/scenarios";
import { resumeOpening, selectTile } from "./harness/savedGame";

const scenario = createScenarioOptions("first-settlement");

/** A working settlement that has already gathered wood and fought off a raid. */
async function openBusySettlement(page: Page) {
  await resumeOpening(page, {
    seed: 7,
    scenario: {
      ...scenario,
      waves: [
        { groups: [{ archetype: "basic", count: 4 }] },
        { groups: [{ archetype: "advanced", count: 12 }] },
      ],
    },
    world: { ...scenario.world, automatic_raids: false, starting_wood: 400 },
    steps: [
      { type: "place_sawmill", x: 5, z: 10 },
      { type: "place_tower", x: 8, z: 8, archetype: "arrow" },
      { type: "place_tower", x: 12, z: 8, archetype: "cannon" },
      { type: "place_tower", x: 12, z: 12, archetype: "cannon" },
      { type: "place_tower", x: 8, z: 11, archetype: "arrow" },
      { until: "built" },
      { type: "start_wave" },
      { until: "completed_waves", value: 1 },
      { advance: 200 },
    ],
  });
}

const canvas = (page: Page) => page.getByTestId("world-3d").locator("canvas");
const started = async (page: Page) =>
  Number((await canvas(page).getAttribute("data-effects-started")) ?? 0);

test("harvests and impacts show up once, and never again after a pause or a load", async ({ page }) => {
  test.setTimeout(150_000);
  await openBusySettlement(page);
  await page.getByTestId("pause-game").click();
  // Everything that happened before the load stays in the past.
  expect(await started(page)).toBeLessThanOrEqual(1);
  await page.getByTestId("pause-game").click();
  await expect.poll(() => started(page), { timeout: 60_000 }).toBeGreaterThan(1);

  await page.getByTestId("start-wave").click();
  await expect(page.getByTestId("raider-count")).not.toHaveText("0", { timeout: 20_000 });
  const before = await started(page);
  await expect.poll(() => started(page), { timeout: 60_000 }).toBeGreaterThan(before + 4);
  await page.screenshot({ path: test.info().outputPath("raid.png") });
  expect(Number(await canvas(page).getAttribute("data-effects-peak"))).toBeLessThanOrEqual(4 * 96);

  await page.getByTestId("pause-game").click();
  const paused = await started(page);
  await selectTile(page, 8, 8);
  await selectTile(page, 12, 12);
  await page.waitForTimeout(1_000);
  expect(await started(page)).toBe(paused);

  await page.getByTestId("return-to-menu").click();
  await page.getByTestId("resume-game").click();
  await expect(page.getByTestId("raid-defense-game")).toBeVisible();
  await page.getByTestId("pause-game").click();
  expect(await started(page)).toBeLessThan(paused);
});

test("a click still reaches the tile under a burst", async ({ page }) => {
  test.setTimeout(120_000);
  await openBusySettlement(page);
  await expect.poll(() => started(page), { timeout: 60_000 }).toBeGreaterThan(0);
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error("the battlefield must be visible");
  await canvas(page).click({ position: { x: box.width / 2, y: box.height / 2 } });
  await expect(page.getByTestId("selected-building")).not.toHaveText("No tile selected");
});

test("players who want less motion see no bursts, and the game goes on alike", async ({ page }) => {
  test.setTimeout(120_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openBusySettlement(page);
  await expect(page.getByTestId("event-feedback")).toContainText("wood gathered", { timeout: 60_000 });
  expect(await canvas(page).getAttribute("data-effects-started")).toBeNull();
});

test("the running game reuses its artwork and shaders", async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    const counted = window as unknown as { graphicsWork: number };
    counted.graphicsWork = 0;
    const gl = WebGL2RenderingContext.prototype as unknown as Record<string, (...args: unknown[]) => unknown>;
    for (const name of ["compileShader", "texImage2D", "texSubImage2D"]) {
      const original = gl[name];
      gl[name] = function (...args) {
        counted.graphicsWork += 1;
        return original.apply(this, args);
      };
    }
  });
  await openBusySettlement(page);
  await expect.poll(() => started(page), { timeout: 60_000 }).toBeGreaterThan(1);
  // The kits come one after the other; only then the game has everything it draws.
  await expect(canvas(page)).toHaveAttribute("data-people", "ready", { timeout: 60_000 });
  await page.waitForTimeout(1_000);
  const work = () => page.evaluate(() => (window as unknown as { graphicsWork: number }).graphicsWork);
  const [before, tick] = [await work(), await started(page)];
  await expect.poll(() => started(page), { timeout: 60_000 }).toBeGreaterThan(tick + 1);
  expect((await work()) - before).toBeLessThan(5);
});
