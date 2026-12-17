import { expect, test } from "@playwright/test";

test("the mobile practice grid paints, erases and resets without shifting controls", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");
  const grid = page.getByRole("img", { name: /Practice grid/ });
  const cell = grid.locator("span").first();
  const paint = page.getByRole("button", { name: "Sun", exact: true });
  const start = page.getByRole("button", { name: "Start over" });
  const colour = () =>
    cell.evaluate((el) => getComputedStyle(el).backgroundColor);
  const blank = await colour();
  await paint.click();
  const box = await paint.boundingBox();
  await cell.click();
  expect(await colour()).not.toBe(blank);
  await page.getByRole("button", { name: "Eraser" }).click();
  await cell.click();
  expect(await colour()).toBe(blank);
  await paint.click();
  await cell.click();
  await start.click();
  expect(await colour()).toBe(blank);
  expect(await paint.boundingBox()).toEqual(box);
  await expect(
    page.getByRole("button", { name: "Create account" }),
  ).toBeInViewport();
});
