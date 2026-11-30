// The Purpose, Fields, Pick lists and the Settings file, checked on screen and in the Export.
import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { book, fakeBookDatabases, start, createCollection, typeBook, isbnBox, downloadExport, openWorkbook, sheetRows } from "./helpers.js";

const fieldNames = page => page.locator(".field-head .name");
const choices = (page, name) => page.getByRole("group", { name: `${name} choices` }).getByRole("button");

test.beforeEach(async ({ context }) => { await fakeBookDatabases(context); });

test("each Purpose shows its word and starter Fields on the first screen", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: /^Donation drive or book sale/ })).toContainText("Boxes · Condition, Price, Category");
  await expect(page.getByRole("button", { name: /^Classroom or school set/ })).toContainText("Class sets · Condition, Reading level");
  await page.getByRole("button", { name: /^Classroom or school set/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Class sets" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Create Class set" })).toBeVisible();
});

test("changing the Purpose in Settings changes the word and adds missing Fields, removing nothing", async ({ page }) => {
  await start(page); // a book sale: Condition, Price, Category
  await createCollection(page, "Box 1");
  await page.goto("/#settings");
  await expect(page.getByLabel("What are you using shelfit for?")).toHaveValue("sale");
  await expect(fieldNames(page)).toHaveText(["Condition", "Price", "Category"]);

  await page.getByLabel("What are you using shelfit for?").selectOption({ label: "Personal or family library" });
  await expect(page.getByRole("status")).toContainText("Purpose set to Personal or family library: added 2 Fields.");
  await expect(fieldNames(page)).toHaveText(["Condition", "Price", "Category", "Location", "Read?"]);
  await page.getByRole("link", { name: "All Shelves" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Shelves" })).toBeVisible();
  await expect(page.locator(".kits .name")).toHaveText(["Box 1"]); // the Collection itself is untouched
});

test("Pick lists grow as Books are saved and are offered back, narrowed as you type", async ({ page }) => {
  await start(page);
  await createCollection(page, "Box 1");
  await page.getByRole("button", { name: "Type an ISBN or title" }).click();
  await isbnBox(page).fill(book("Hatchet").isbn);
  await page.getByRole("textbox", { name: "Condition" }).fill("Good");
  await page.getByRole("button", { name: "Save & type next" }).click();
  await expect(isbnBox(page)).toHaveValue("");
  await isbnBox(page).fill(book("The Odyssey").isbn);
  await page.getByRole("textbox", { name: "Condition" }).fill("Fair");
  await page.getByRole("button", { name: "Save & type next" }).click();
  await expect(isbnBox(page)).toHaveValue("");
  await expect(page.getByRole("textbox", { name: "Condition" })).toHaveValue("Fair"); // carried over

  await page.getByRole("textbox", { name: "Condition" }).fill("");
  await expect(choices(page, "Condition")).toHaveText(["Fair", "Good"]);
  await page.getByRole("textbox", { name: "Condition" }).fill("g");
  await expect(choices(page, "Condition")).toHaveText(["Good"]);
  await choices(page, "Condition").first().click();
  await expect(page.getByRole("textbox", { name: "Condition" })).toHaveValue("Good");
});

test("renaming a Field changes the Export's columns and marks exported Boxes as changed", async ({ page }) => {
  await start(page);
  await createCollection(page, "Box 1");
  await typeBook(page, { isbn: book("Hatchet").isbn });
  await downloadExport(page);
  await expect(page.locator(".kits li").filter({ hasText: "Box 1" })).toContainText("Exported");

  await page.goto("/#settings");
  page.once("dialog", dialog => dialog.accept("Price (USD)"));
  await page.getByRole("button", { name: "Rename Price" }).click();
  await expect(fieldNames(page)).toHaveText(["Condition", "Price (USD)", "Category"]);
  await page.goto("/#");
  await expect(page.locator(".kits li").filter({ hasText: "Box 1" })).toContainText("Changed since export");
  const workbook = await openWorkbook(await downloadExport(page));
  expect(sheetRows(workbook.getWorksheet("Box 1"))[0]).toEqual(
    ["ISBN", "Title", "Author", "Publisher", "Year", "Copies", "Condition", "Price (USD)", "Category", "First scanned"]);
});

test("a Settings file moves the Purpose, Fields and Pick lists to another phone", async ({ page, browser }) => {
  await start(page, "Classroom or school set");
  await page.goto("/#settings");
  await page.getByLabel("New Field").fill("Room");
  await page.getByRole("button", { name: "Add Field" }).click();
  await expect(fieldNames(page)).toHaveText(["Condition", "Reading level", "Room"]);
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Save Settings file" }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^shelfit-settings-\d{4}-\d{2}-\d{2}\.json$/);
  const file = JSON.parse(readFileSync(await download.path(), "utf8"));
  expect(file).toMatchObject({ app: "shelfit", kind: "settings", purpose: "classroom" });

  // Another phone: a fresh browser profile that chose a different Purpose.
  const other = await browser.newContext();
  const otherPage = await other.newPage();
  await start(otherPage, "Something else");
  await otherPage.goto("/#settings");
  await otherPage.getByText("Load Settings file").locator("input").setInputFiles(await download.path());
  await expect(otherPage.getByRole("status")).toContainText("Settings loaded: added 3 Fields");
  await expect(otherPage.getByLabel("What are you using shelfit for?")).toHaveValue("classroom");
  await expect(otherPage.locator(".field-head .name")).toHaveText(["Condition", "Reading level", "Room"]);
  await other.close();
});
