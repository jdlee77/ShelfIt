// The frame around the screens: a band across the top on a phone, a sidebar on a computer.
import { test, expect, devices } from "@playwright/test";
import { fakeBookDatabases, start, createCollection, typeBook, book } from "./helpers.js";

test("on a phone, a band shows the app's name, or the back link, and the screen's links", async ({ page, context }) => {
  await fakeBookDatabases(context);
  await start(page);
  const band = page.getByRole("banner");
  await expect(band.getByRole("link", { name: "shelfit" })).toBeVisible();
  await expect(band.getByRole("link", { name: "Settings" })).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Places" })).toBeHidden();
  await createCollection(page, "Box 1");
  await expect(band.getByRole("link", { name: "All Boxes" })).toBeVisible();
  await band.getByRole("link", { name: "Edit Box" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Edit Box" })).toBeVisible();
});

test.describe("on a computer", () => {
  const { viewport, userAgent } = devices["Desktop Chrome"];
  test.use({ viewport, userAgent, isMobile: false, hasTouch: false, deviceScaleFactor: 1 });

  test("a sidebar lists every Collection with its count, marks the open one, and has the app's places, Loans included", async ({ page, context }) => {
    await fakeBookDatabases(context);
    await start(page, "Classroom or school set");
    const side = page.getByRole("complementary", { name: "Places" });
    await expect(side.getByText("Class sets")).toBeVisible();
    await expect(page.getByRole("banner")).toBeHidden();
    await createCollection(page, "Shelf A");
    await typeBook(page, { isbn: book("Hatchet").isbn });
    const shelf = side.getByRole("link", { name: "Shelf A 1" });
    await expect(shelf).toHaveAttribute("aria-current", "page");
    for (const place of ["Loans", "Phone scanner", "Export", "Help", "Settings"]) await expect(side.getByRole("link", { name: place })).toBeVisible();
    await side.getByRole("link", { name: "Loans" }).click();
    await expect(side.getByRole("link", { name: "Loans" })).toHaveAttribute("aria-current", "page");
    await expect(shelf).not.toHaveAttribute("aria-current", "page");
  });
});
