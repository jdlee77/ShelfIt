// The tour: offered on first visit, stepped through, reopened from Help; and the author credit.
import { test, expect } from "@playwright/test";
import { tourSteps } from "../../src/tour.js";
import { start } from "./helpers.js";

const TOUR_STEPS = tourSteps({ one: "Box", many: "Boxes" }); // worded for a book sale
const stepNumber = title => TOUR_STEPS.findIndex(step => step.title === title) + 1;

const offer = page => page.getByRole("complementary", { name: "Take the tour" });

test("after choosing a Purpose, the tour is offered; it walks through every step in that Purpose's words", async ({ page }) => {
  await start(page);
  await expect(offer(page)).toContainText("New to shelfit?");
  await offer(page).getByRole("link", { name: "Take the tour" }).click();

  for (const [i, step] of TOUR_STEPS.entries()) {
    await expect(page.getByText(`Step ${i + 1} of ${TOUR_STEPS.length}`)).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(step.title);
    await expect(page.locator(".tour-points li")).toHaveCount(step.points.length);
    // Every step fits a phone screen, with no sideways scrolling.
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    if (i < TOUR_STEPS.length - 1) await page.getByRole("link", { name: "Next" }).click();
  }

  // Back works, and the last step credits the author.
  await page.getByRole("link", { name: "Back" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(TOUR_STEPS.at(-2).title);
  await page.getByRole("link", { name: "Next" }).click();
  await expect(page.locator(".made-by")).toHaveText("shelfit by Jon Lee");

  await page.getByRole("link", { name: "Start using shelfit" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Boxes" })).toBeVisible();
  await expect(offer(page)).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Boxes" })).toBeVisible();
  await expect(offer(page)).toHaveCount(0);
});

test("the Purpose and Fields step opens Settings, and Help brings the tour back", async ({ page }) => {
  await start(page);
  await page.goto(`/#help/${stepNumber("Your Purpose and Fields")}`);
  await expect(page.getByRole("heading", { level: 1, name: "Your Purpose and Fields" })).toBeVisible();
  await expect(page.locator(".tour-intro")).toContainText("now Box");
  await page.getByRole("link", { name: "Open Settings" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();

  await page.getByRole("link", { name: "All Boxes" }).click();
  await page.getByRole("link", { name: "Help" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Welcome to shelfit" })).toBeVisible();
  await page.getByRole("link", { name: "Skip tour" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Boxes" })).toBeVisible();
});

test("Not now puts the offer away for good", async ({ page }) => {
  await start(page);
  await offer(page).getByRole("button", { name: "Not now" }).click();
  await expect(offer(page)).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Boxes" })).toBeVisible();
  await expect(offer(page)).toHaveCount(0);
});

test("Jon Lee is credited as the author, linking to his contact page in a new tab", async ({ page }) => {
  for (const address of ["/", "/#settings"]) {
    await page.goto(address);
    const link = page.locator(".made-by").getByRole("link", { name: "Jon Lee" });
    await expect(link).toHaveAttribute("href", "https://jdlee77.github.io/");
    await expect(link).toHaveAttribute("target", "_blank");
  }
  await expect(page.locator('meta[name="author"]')).toHaveAttribute("content", "Jon Lee");
});

test("with Loans on, the tour has a Lend books step; a book sale's tour doesn't", async ({ page }) => {
  await start(page, "Classroom or school set");
  await page.goto("/#help/1");
  const total = tourSteps({ one: "Class set", many: "Class sets" }, { loans: true }).length;
  await expect(page.getByText(`Step 1 of ${total}`)).toBeVisible();
  expect(total).toBe(TOUR_STEPS.length + 1);
  await page.goto(`/#help/${total - 1}`);
  await expect(page.getByRole("heading", { level: 1, name: "Lend books" })).toBeVisible();
});

test("the tour covers the Phone scanner: linking a phone to a computer, and scanning from it", async ({ page }) => {
  await start(page);
  await page.goto(`/#help/${stepNumber("Link your phone to a computer")}`);
  await expect(page.locator(".tour-points")).toContainText("Scan that code with your phone's camera");
  await page.getByRole("link", { name: "Next" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Scan from your phone" })).toBeVisible();
  await expect(page.locator(".tour-points")).toContainText("Open a Box on the computer");
  await page.getByRole("link", { name: "Back" }).click();
  await page.getByRole("link", { name: "Open Phone scanner" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Phone scanner" })).toBeVisible();
});

test("with Loans on, the phone scanner step mentions the Lend and Return desks", () => {
  const withLoans = tourSteps({ one: "Class set", many: "Class sets" }, { loans: true });
  const step = withLoans.find(s => s.title === "Scan from your phone");
  expect(step.points.join(" ")).toContain("Lend or Return desk");
  expect(TOUR_STEPS.find(s => s.title === "Scan from your phone").points.join(" ")).not.toContain("Lend or Return desk");
});
