import { expect, test, type Page } from "@playwright/test";
import { createScenarioOptions } from "../src/scenarios";
import { resumeOpening, selectTile } from "./harness/savedGame";

const scenario = createScenarioOptions("first-settlement");

/** One tiny raid, so that the run is won after a minute. */
async function openShortGame(page: Page, until: "last raid" | "won") {
  await resumeOpening(page, {
    seed: 7,
    scenario: {
      ...scenario,
      waves: [{ groups: [{ archetype: "basic", count: 1 }] }],
      objectives: [
        { kind: "keep_town_hall", target: 100 },
        { kind: "store_wood", target: 450 },
      ],
    },
    world: { ...scenario.world, automatic_raids: false, starting_wood: 400 },
    steps: [
      { type: "place_tower", x: 8, z: 8, archetype: "arrow" },
      { type: "place_tower", x: 12, z: 8, archetype: "arrow" },
      { type: "place_tower", x: 12, z: 12, archetype: "arrow" },
      { type: "place_tower", x: 8, z: 12, archetype: "arrow" },
      { until: "built" },
      { type: "start_wave" },
      { until: "night" },
      ...(until === "won" ? [{ until: "completed_waves" as const, value: 1 }] : []),
    ],
  });
}

test("a won scenario shows its goals and can go on with endless raids", async ({ page }) => {
  test.setTimeout(120_000);
  await openShortGame(page, "last raid");
  const goals = page.getByTestId("scenario-objectives");
  await expect(goals.locator("[data-status=open]")).toHaveCount(2);
  await expect(page.getByTestId("game-notice")).toContainText("Raid 1 of 1");

  const outcome = page.getByTestId("game-outcome");
  await expect(outcome).toContainText("You held the settlement", { timeout: 60_000 });
  const settled = outcome.getByTestId("outcome-objectives");
  await expect(settled.locator("[data-status=achieved]")).toContainText("Town Hall");
  await expect(settled.locator("[data-status=failed]")).toContainText("450 wood in store");
  // This scenario was changed, so winning it opens nothing.
  await expect(page.getByTestId("opened-scenario")).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath("victory.png") });

  await page.getByTestId("continue-endless").click();
  await expect(outcome).toHaveCount(0);
  await page.getByTestId("start-wave").click();
  await expect(page.getByTestId("game-notice")).toContainText("Raid 2 is coming");

  // The choice is part of the saved run.
  await page.reload();
  await expect(page.getByTestId("raid-defense-game")).toBeVisible();
  await expect(outcome).toHaveCount(0);
  await expect(page.getByTestId("game-notice")).toContainText("Raid 2");
});

test("on a phone the outcome fits, and the raid button goes on after it is closed", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openShortGame(page, "won");
  const button = page.getByTestId("continue-endless");
  await expect(button).toBeInViewport();
  expect((await button.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await page.screenshot({ path: test.info().outputPath("phone.png") });
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("game-outcome")).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath("phone-goals.png") });
  await page.getByTestId("start-wave").click();
  await expect(page.getByTestId("start-wave")).toHaveText("Start raid now");
});

test("winning a scenario opens the next one", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/");
  await expect(page.getByTestId("scenario-first-settlement")).toBeEnabled();
  await expect(page.getByTestId("scenario-the-pass")).toBeDisabled();
  await expect(page.getByTestId("scenario-picker")).toContainText("Win “First settlement” to open this scenario.");

  // The authored scenario, unchanged, played to its end by the real engine.
  const ring = [
    ["arrow", 8, 8], ["arrow", 12, 12], ["cannon", 12, 8], ["cannon", 8, 11], ["arrow", 10, 7], ["arrow", 10, 13],
    ["cannon", 7, 10], ["cannon", 13, 10], ["arrow", 7, 7], ["arrow", 13, 13], ["cannon", 13, 7], ["cannon", 7, 13],
    ["cannon", 9, 6], ["cannon", 11, 14], ["cannon", 6, 9], ["cannon", 14, 11],
  ] as const;
  await resumeOpening(page, {
    seed: 7,
    steps: [
      { type: "place_sawmill", x: 5, z: 10 },
      ...ring.flatMap(([archetype, x, z]) => [
        { until: "wood" as const, value: 60 },
        { until: "day" as const },
        { type: "place_tower" as const, x, z, archetype },
        { until: "built" as const },
      ]),
      { until: "completed_waves", value: scenario.waves.length },
    ],
  });
  await expect(page.getByTestId("game-outcome")).toBeVisible();
  await expect(page.getByTestId("opened-scenario")).toContainText("The pass");
  await page.getByTestId("game-outcome").getByRole("button", { name: "Main menu" }).click();
  await expect(page.getByTestId("won-first-settlement")).toContainText("optional goals");
  await expect(page.getByTestId("scenario-iron-warband")).toBeDisabled();
  await page.reload();
  // A returning player goes on with the first scenario that is not won yet.
  await expect(page.getByTestId("scenario-the-pass")).toBeChecked();
  await page.screenshot({ path: test.info().outputPath("menu.png"), fullPage: true });

  await page.getByTestId("new-game").click();
  await page.getByRole("button", { name: "Replace and start" }).click();
  await expect(page.getByTestId("raid-defense-game")).toBeVisible();
  await selectTile(page, 5, 5);
  await expect(page.getByTestId("selected-building")).toContainText("Rock");
  await page.waitForTimeout(1_000);
  await page.screenshot({ path: test.info().outputPath("pass.png") });
});
