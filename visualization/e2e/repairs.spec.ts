import { expect, test } from "@playwright/test";
import { createStandardScenarioOptions } from "../src/scenarioOptions";
import { resumeOpening, selectTile } from "./harness/savedGame";

// A raid damages the Storage house it loots; by day a worker repairs it with real wood.
test("shows raid damage, takes a repair order and repairs the building by day", async ({ page }) => {
  test.setTimeout(120_000);
  await resumeOpening(page, {
    seed: 7,
    scenario: {
      raid_timing: "manual",
      starting_supplies: "rich",
      waves: Array.from({ length: 3 }, () => ({ groups: [{ archetype: "advanced", count: 4 }] })),
      raiders: createStandardScenarioOptions().raiders,
    },
    steps: [
      { type: "place_storage_house", x: 10, z: 4 },
      { type: "place_sawmill", x: 11, z: 3 },
      { advance: 3_000 },
      { type: "start_wave" },
      { until: "completed_waves", value: 1 },
    ],
  });

  await page.getByTestId("pause-game").click();
  await selectTile(page, 10, 4);
  const selected = page.getByTestId("selected-building");
  await expect(selected).toContainText("/110 health");
  await page.screenshot({ path: test.info().outputPath("damaged.png") });
  await page.getByTestId("pause-game").click();

  const priority = page.getByTestId("repair-priority");
  await expect(priority).toContainText("after building");
  await priority.click();
  await expect(priority).toContainText("first");
  await expect(selected).not.toContainText("health", { timeout: 60_000 });
});
