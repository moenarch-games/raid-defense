import { expect, test } from "@playwright/test";
import { createScenarioOptions } from "../src/scenarios";
import { resumeOpening, selectTile } from "./harness/savedGame";

const scenario = createScenarioOptions("the-frontier");
const world = { ...scenario.world, automatic_raids: false, starting_wood: 400 };

test("a worker explores new land and an outpost secures it", async ({ page }) => {
  test.setTimeout(180_000);
  await resumeOpening(page, { seed: 7, scenario, world, steps: [{ advance: 1 }] });
  await expect(page.locator("footer")).toContainText("Map 33×33");

  await selectTile(page, 26, 9);
  const selected = page.getByTestId("selected-building");
  await expect(selected).toHaveText("Unknown land");
  await page.screenshot({ path: test.info().outputPath("unknown.png") });

  // The orders are given on a phone, with finger-sized controls.
  await page.setViewportSize({ width: 390, height: 844 });
  const explore = page.getByTestId("explore-region");
  await explore.scrollIntoViewIfNeeded();
  expect((await explore.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await explore.click();
  await expect(selected).toContainText("a worker is exploring it");
  await expect(selected).toContainText("explored, needs an Outpost", { timeout: 60_000 });
  await expect(page.getByTestId("game-notice")).toContainText("Build an Outpost there");

  await page.getByTestId("build-outpost").click();
  await selectTile(page, 23, 9);
  await page.getByTestId("place-selected-cell").click();
  await expect(selected).toContainText("Outpost construction");
  await page.screenshot({ path: test.info().outputPath("phone.png") });
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(selected).toContainText("secures this land", { timeout: 90_000 });
  await selectTile(page, 26, 9);
  await expect(selected).toHaveText("Empty tile");
  await page.screenshot({ path: test.info().outputPath("claimed.png") });
});

test("a fallen outpost idles the land until a new one stands", async ({ page }) => {
  test.setTimeout(180_000);
  await resumeOpening(page, {
    seed: 7,
    scenario: {
      ...scenario,
      raiders: { ...scenario.raiders, basic: { ...scenario.raiders.basic, damage: 200 } },
      waves: [{ groups: [{ archetype: "basic", count: 6 }] }],
    },
    world,
    steps: [
      { type: "explore_region", region: 0 },
      { until: "region", value: "discovered" },
      { type: "place_outpost", x: 23, z: 9 },
      { until: "region", value: "claimed" },
      { type: "place_sawmill", x: 26, z: 9 },
      { until: "outpost_stock", value: 40 },
      { type: "start_wave" },
      { until: "region", value: "lost" },
      { until: "completed_waves", value: 1 },
    ],
  });
  // The last raid of the scenario is over; look at the settlement instead of starting anew.
  await page.getByRole("button", { name: "Look at the settlement" }).click();
  await selectTile(page, 26, 9);
  const selected = page.getByTestId("selected-building");
  await expect(selected).toContainText("Sawmill");
  await expect(selected).toContainText("stands idle · lost, needs a new Outpost");
  await page.screenshot({ path: test.info().outputPath("lost.png") });

  await page.getByTestId("build-outpost").click();
  await selectTile(page, 23, 8);
  await page.getByTestId("place-selected-cell").click();
  await expect(selected).toContainText("secures this land", { timeout: 120_000 });
  await selectTile(page, 26, 9);
  await expect(selected).not.toContainText("stands idle");
});
