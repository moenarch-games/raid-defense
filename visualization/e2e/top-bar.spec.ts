import { expect, test } from "@playwright/test";

for (const lang of ["en", "de"]) {
  test(`the figures of the top bar stay clear of its buttons (${lang})`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.goto(`/?screen=game&new=1&seed=24301&lang=${lang}`);
    await expect(page.getByTestId("cycle-timer")).toBeVisible();
    for (const width of [1920, 1600, 1440, 1280, 1024, 800]) {
      await page.setViewportSize({ width, height: 800 });
      const faults = await page.evaluate(() => {
        const buttons = document.querySelector(".top-actions")!.getBoundingClientRect();
        return [...document.querySelectorAll(".status-strip > div")]
          .filter((entry) => {
            const box = entry.getBoundingClientRect();
            const covered =
              box.right > buttons.left &&
              box.left < buttons.right &&
              box.bottom > buttons.top &&
              box.top < buttons.bottom;
            return covered || box.right > window.innerWidth;
          })
          .map((entry) => entry.textContent);
      });
      expect(faults, `hidden at ${width}px`).toEqual([]);
    }
  });
}
