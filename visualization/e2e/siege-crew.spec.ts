import { expect, test } from "@playwright/test";
import { createScenarioOptions } from "../src/scenarios";
import { resumeOpening, selectTile } from "./harness/savedGame";

test("workers walk into a siege tower, fight from inside and come back out", async ({ page }) => {
  test.setTimeout(150_000);
  const scenario = createScenarioOptions("the-horde");
  await resumeOpening(page, {
    seed: 7,
    scenario: { ...scenario, waves: [{ groups: [{ archetype: "basic", count: 16 }] }] },
    world: { ...scenario.world, automatic_raids: false },
    steps: [
      { type: "place_tower", x: 8, z: 8, archetype: "siege" },
      { until: "built" },
      { advance: 60 },
    ],
  });
  await selectTile(page, 8, 8);
  const selected = page.getByTestId("selected-building");
  const crew = page.getByTestId("tower-crew");
  await expect(selected).toContainText("no crew, cannot shoot");
  await expect(page.getByTestId("game-notice")).toContainText("has no crew");
  await expect(page.getByTestId("duty-value")).toHaveCount(0);

  // The same order works with a finger-sized control on a phone.
  await page.setViewportSize({ width: 390, height: 844 });
  await crew.scrollIntoViewIfNeeded();
  expect((await crew.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await crew.click();
  await page.setViewportSize({ width: 1280, height: 800 });

  await expect(page.getByTestId("duty-value")).toHaveText("2");
  await expect(selected).toContainText("crew inside", { timeout: 30_000 });

  await page.getByTestId("start-wave").click();
  await expect(page.getByTestId("cycle-timer")).toContainText("Night", { timeout: 30_000 });
  await expect(crew).toBeDisabled();
  // The tower fires while raiders still arrive, so all sixteen are hardly ever there at once.
  const raiders = async () => Number(await page.getByTestId("raider-count").textContent());
  await expect.poll(raiders, { timeout: 20_000, intervals: [100] }).toBeGreaterThanOrEqual(12);
  await expect.poll(raiders, { timeout: 60_000 }).toBeLessThan(12);
  await page.screenshot({ path: test.info().outputPath("siege.png") });

  await expect(page.getByTestId("completed-waves-value")).toHaveText("1", { timeout: 60_000 });
  await crew.click();
  // What is said of it stands only until the next thing happens, so look at what stays.
  await expect(page.getByTestId("duty-value")).toHaveCount(0);
});
