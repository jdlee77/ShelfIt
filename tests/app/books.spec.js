// The main path, the way a person would use it on a phone: choose a Purpose, create a Box, scan
// books (from photos here), let Lookup fill in the details, count copies, and Export.
import { test, expect } from "@playwright/test";
import {
  FAKE_CAMERA_ARGS, BOOKS, book, barcodePicture, notIsbnPicture, fakeBookDatabases, start, createCollection,
  titleBox, isbnBox, listedTitles, downloadExport, openWorkbook, sheetRows,
} from "./helpers.js";

test.use({ launchOptions: { args: FAKE_CAMERA_ARGS } });

const hatchet = book("Hatchet");
const odyssey = book("The Odyssey");
const scanPhoto = (page, picture) => page.getByLabel("Take a photo").setInputFiles(picture);
const at = (h, m) => new Date(`2026-11-30T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00-08:00`);

test("choose a Purpose, scan books, count copies, and Export a workbook", async ({ page, context }) => {
  const asked = await fakeBookDatabases(context);
  await page.clock.setFixedTime(at(9, 0));

  // First open: what is shelfit for? A book sale calls a Collection a Box.
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "What are you using shelfit for?" })).toBeVisible();
  await page.getByRole("button", { name: /^Donation drive or book sale/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Boxes" })).toBeVisible();
  await expect(page.getByText("No Boxes yet")).toBeVisible();
  await createCollection(page, "Box 1");

  // Scan Hatchet: Lookup fills in the details; the sale's starter Fields are on the form.
  await page.getByRole("button", { name: "Scan" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Scan Books" })).toBeVisible();
  await scanPhoto(page, barcodePicture(hatchet.isbn));
  await expect(page.getByRole("heading", { level: 1, name: "New Book" })).toBeVisible();
  await expect(isbnBox(page)).toHaveValue(hatchet.isbn);
  await expect(titleBox(page)).toHaveValue("Hatchet");
  await expect(page.getByRole("textbox", { name: "Author" })).toHaveValue("Gary Paulsen");
  await expect(page.getByText("Details found")).toBeVisible();
  await expect(page.locator(".field-input label")).toHaveText(["ISBN", "Title", "Author", "Publisher", "Year", "Condition", "Price", "Category"]);
  await page.getByRole("textbox", { name: "Condition" }).fill("Good");
  await page.getByRole("textbox", { name: "Price" }).fill("2.00");
  await page.getByRole("button", { name: "Save & scan next" }).click();

  // Hatchet again: one more copy, no form, with Undo.
  await expect(page.getByRole("heading", { level: 1, name: "Scan Books" })).toBeVisible();
  await scanPhoto(page, barcodePicture(hatchet.isbn));
  await expect(page.getByRole("status")).toContainText("Hatchet: now 2 copies.");
  await scanPhoto(page, barcodePicture(hatchet.isbn));
  await expect(page.getByRole("status")).toContainText("Hatchet: now 3 copies.");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("status")).toContainText("Undone: Hatchet is back to 2 copies.");

  // The Odyssey: the previous Book's Field values carry over.
  await page.clock.setFixedTime(at(9, 10));
  await scanPhoto(page, barcodePicture(odyssey.isbn));
  await expect(titleBox(page)).toHaveValue("The Odyssey");
  await expect(page.getByRole("textbox", { name: "Condition" })).toHaveValue("Good");
  await page.getByRole("button", { name: "Save", exact: true }).click();

  // The Box lists both, in scan order, with copies.
  await expect(page.getByRole("heading", { level: 1, name: "Box 1" })).toBeVisible();
  await expect(listedTitles(page)).toHaveText(["Hatchet", "The Odyssey"]);
  await expect(page.locator(".books .copies")).toHaveText(["× 2", "× 1"]);
  await expect(page.getByText("2 Books · 3 copies")).toBeVisible();
  expect(asked).toEqual([hatchet.isbn, odyssey.isbn]); // only the ISBN is ever sent, once per new Book

  // Everything is still there after closing and reopening the app.
  await page.reload();
  await expect(listedTitles(page)).toHaveText(["Hatchet", "The Odyssey"]);

  await page.clock.setFixedTime(at(10, 0));
  const download = await downloadExport(page);
  expect(download.suggestedFilename()).toBe("shelfit-2026-11-30.xlsx");
  const workbook = await openWorkbook(download);
  expect(workbook.worksheets.map(s => s.name)).toEqual(["Summary", "Box 1"]);
  expect(sheetRows(workbook.getWorksheet("Summary")).map(r => r.slice(0, 4))).toEqual([
    ["Box name", "Created", "Books", "Copies"],
    ["Box 1", expect.any(Date), 2, 3],
  ]);
  expect(sheetRows(workbook.getWorksheet("Box 1")).map(r => r.slice(0, 8))).toEqual([
    ["ISBN", "Title", "Author", "Publisher", "Year", "Copies", "Condition", "Price"],
    [hatchet.isbn, "Hatchet", "Gary Paulsen", "Test Press", 2001, 2, "Good", "2.00"],
    [odyssey.isbn, "The Odyssey", "Homer", "Test Press", 2001, 1, "Good", "2.00"],
  ]);
});

test("a code that isn't an ISBN says so, and offers to type the title", async ({ page, context }) => {
  await fakeBookDatabases(context);
  await start(page);
  await createCollection(page, "Box 1");
  await page.getByRole("button", { name: "Scan" }).click();
  await scanPhoto(page, notIsbnPicture);
  await expect(page.getByRole("heading", { level: 1, name: "That's not an ISBN" })).toBeVisible();
  await expect(page.getByRole("alert")).toContainText("4006381333931");

  // Scan again goes back to the camera; Type the title opens the Book form.
  await page.getByRole("button", { name: "Scan again" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Scan Books" })).toBeVisible();
  await scanPhoto(page, notIsbnPicture);
  await page.getByRole("button", { name: "Type the title" }).click();
  await titleBox(page).fill("Parish Hymnal (1952)");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(listedTitles(page)).toHaveText(["Parish Hymnal (1952)"]);
});

test("every test book's barcode reads from a photo", async ({ page, context }) => {
  await fakeBookDatabases(context);
  await start(page);
  await createCollection(page, "Box 1");
  await page.getByRole("button", { name: "Scan" }).click();
  for (const b of BOOKS) {
    await scanPhoto(page, barcodePicture(b.isbn));
    await expect(isbnBox(page), b.title).toHaveValue(b.isbn, { timeout: 10000 });
    await expect(titleBox(page), b.title).toHaveValue(b.title);
    await page.getByRole("button", { name: "Save & scan next" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Scan Books" })).toBeVisible();
  }
  await page.getByRole("button", { name: "Back to Box" }).click();
  await expect(listedTitles(page)).toHaveText(BOOKS.map(b => b.title));
});

test("scanning a book that's in another Box notes it without stopping", async ({ page, context }) => {
  await fakeBookDatabases(context);
  await start(page);
  await createCollection(page, "Box 1");
  await page.getByRole("button", { name: "Scan" }).click();
  await scanPhoto(page, barcodePicture(hatchet.isbn));
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("link", { name: "All Boxes" }).click();
  await createCollection(page, "Box 2");
  await page.getByRole("button", { name: "Scan" }).click();
  await scanPhoto(page, barcodePicture(hatchet.isbn));
  await expect(page.getByText("Also in Box 1.")).toBeVisible();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(listedTitles(page)).toHaveText(["Hatchet"]);
});
