// The dataset file: save everything on one device, then add it to, or replace, another's.
import { test, expect } from "@playwright/test";
import { book, fakeBookDatabases, start, createCollection, typeBook, listedTitles } from "./helpers.js";

const hatchet = book("Hatchet");

test("a dataset file, Loans included, is added to another device's Books or replaces them", async ({ page, browser }, testInfo) => {
  // A classroom with Hatchet on Shelf A, lent to Sam.
  await fakeBookDatabases(page.context());
  await start(page, "Classroom or school set");
  await createCollection(page, "Shelf A");
  await typeBook(page, { isbn: hatchet.isbn });
  await expect(listedTitles(page)).toHaveText(["Hatchet"]);
  await page.goto("/#lend");
  await page.getByLabel("Someone new").fill("Sam");
  await page.getByRole("button", { name: "Add and lend" }).click();
  await page.getByLabel("Or type the ISBN").fill(hatchet.isbn);
  await page.keyboard.press("Enter");
  await expect(page.locator(".notice[role=status]")).toContainText("Lent Hatchet to Sam");

  await page.goto("/#settings");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Save dataset file" }).click()]);
  expect(download.suggestedFilename()).toMatch(/^shelfit-dataset-\d{4}-\d{2}-\d{2}\.json$/);
  const file = testInfo.outputPath(download.suggestedFilename());
  await download.saveAs(file);

  // Another device: a book sale with its own Box 1.
  const context = await browser.newContext();
  await fakeBookDatabases(context);
  const other = await context.newPage();
  await start(other);
  await createCollection(other, "Box 1");
  await other.goto("/#settings");
  await other.getByLabel("Load dataset file").setInputFiles(file);
  const ask = other.getByRole("alertdialog", { name: "Load dataset file" });
  await expect(ask).toContainText("This file has 1 Box with 1 Book (1 copy) and 1 Loan");
  await ask.getByRole("button", { name: "Add to mine" }).click();
  await expect(other.getByRole("status")).toContainText("Added 1 Box with 1 Book from the dataset file.");
  await other.goto("/#");
  await expect(other.locator(".kits .name")).toHaveText(["Box 1", "Shelf A"]);
  await other.goto("/#loans");
  await expect(other.locator("main")).toContainText("Sam"); // the Loan came too, and turned Loans on

  // Replace: asks first, naming the Loan that would go, then takes the file's Purpose too.
  await other.goto("/#settings");
  await other.getByLabel("Load dataset file").setInputFiles(file);
  await other.getByRole("button", { name: "Replace mine" }).click();
  const sure = other.getByRole("alertdialog", { name: "Replace your Boxes?" });
  await expect(sure).toContainText("This deletes your 2 Boxes (1 Book) and 1 Loan from this device");
  await sure.getByRole("button", { name: "Yes, replace mine" }).click();
  await expect(other.getByRole("status")).toContainText("Replaced with the dataset file: 1 Class set.");
  await other.goto("/#");
  await expect(other.getByRole("heading", { level: 1, name: "Class sets" })).toBeVisible();
  await expect(other.locator(".kits .name")).toHaveText(["Shelf A"]);
});
