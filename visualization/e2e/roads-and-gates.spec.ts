import { expect, test } from "@playwright/test";
import { resumeOpening, selectTile } from "./harness/savedGame";

test("lays a road tile by tile and moves a gate by day but not during a raid", async ({ page }) => {
  test.setTimeout(150_000);
  await resumeOpening(page, {
    seed: 7,
    scenario: { raid_timing: "manual", starting_supplies: "rich" },
    steps: [{ type: "place_gate", x: 10, z: 5 }, { until: "built" }],
  });
  const feedback = page.getByTestId("event-feedback");
  const selected = page.getByTestId("selected-building");

  // The road tool stays in hand until it is cancelled.
  await page.getByTestId("build-road").click();
  for (const z of [6, 7, 8]) {
    await selectTile(page, 10, z);
    await page.getByTestId("place-selected-cell").click();
    await expect(feedback).toContainText(`Road built at 10, ${z}`);
  }
  await page.getByTestId("cancel-placement").click();
  await selectTile(page, 10, 7);
  await expect(selected).toContainText("Road · everyone walks at 160% speed");

  await selectTile(page, 10, 5);
  const toggle = page.getByTestId("toggle-gate");
  await expect(selected).toContainText("Gate · open");
  await toggle.click();
  await expect(selected).toContainText("Gate · closed");
  await page.screenshot({ path: test.info().outputPath("closed-gate.png") });

  await page.getByTestId("start-wave").click();
  await toggle.click();
  await expect(selected).toContainText("Gate · open");
  await expect(page.getByTestId("cycle-timer")).toContainText("Night", { timeout: 30_000 });
  await expect(toggle).toBeDisabled();
  await expect(toggle).toContainText("locked during the raid");
});

test("refuses to close the last way, and the control fits a phone", async ({ page }) => {
  test.setTimeout(120_000);
  await resumeOpening(page, {
    seed: 7,
    scenario: { raid_timing: "manual", starting_supplies: "rich" },
    steps: [
      { type: "place_storage_house", x: 9, z: 0 },
      { type: "place_storage_house", x: 11, z: 0 },
      { type: "place_gate", x: 10, z: 1 },
      { until: "built" },
    ],
  });
  await selectTile(page, 10, 1);
  const toggle = page.getByTestId("toggle-gate");
  await page.setViewportSize({ width: 390, height: 844 });
  await toggle.scrollIntoViewIfNeeded();
  const box = await toggle.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  await toggle.click();
  await expect(page.getByTestId("event-feedback")).toContainText("without a way. It stays open");
  await expect(toggle).toContainText("Close gate");
  await page.screenshot({ path: test.info().outputPath("phone.png") });
});
