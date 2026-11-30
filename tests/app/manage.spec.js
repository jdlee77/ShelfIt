// Keeping the count right after the fact: edit Books, set Copies, delete, and manage Collections.
import { test, expect } from "@playwright/test";
import { book, fakeBookDatabases, start, createCollection, typeBook, titleBox, isbnBox, listedTitles } from "./helpers.js";

const hatchet = book("Hatchet");
const odyssey = book("The Odyssey");
const copiesShown = page => page.locator("#book-copies");

test.beforeEach(async ({ page, context }) => {
  await fakeBookDatabases(context);
  await start(page);
  await createCollection(page, "Box 1");
});

test("a typed ISBN is looked up as it's typed; typing it again adds a copy", async ({ page }) => {
  await page.getByRole("button", { name: "Type an ISBN or title" }).click();
  await isbnBox(page).fill(hatchet.isbn);
  await expect(titleBox(page)).toHaveValue("Hatchet");
  await page.getByRole("button", { name: "Save & type next" }).click();
  await expect(isbnBox(page)).toHaveValue("");

  // An older 10-digit ISBN for the same book matches it.
  await isbnBox(page).fill("1416936475");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Hatchet: now 2 copies.");
  await expect(page.locator(".books .copies")).toHaveText(["× 2"]);
});

test("a wrong ISBN, or no ISBN and no Title, is refused with the form kept", async ({ page }) => {
  await typeBook(page, { isbn: "9781416936470" });
  await expect(page.getByRole("alert")).toContainText("That's not an ISBN");
  await expect(isbnBox(page)).toHaveValue("9781416936470");
  await isbnBox(page).fill("");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("A Book needs an ISBN or a Title.");
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByText("No Books yet")).toBeVisible();
});

test("edit a Book's details, set its Copies by hand, and delete it", async ({ page }) => {
  await typeBook(page, { isbn: hatchet.isbn });
  await expect(listedTitles(page)).toHaveText(["Hatchet"]);
  await typeBook(page, { isbn: odyssey.isbn });
  await expect(listedTitles(page)).toHaveText(["Hatchet", "The Odyssey"]);

  await page.getByRole("link", { name: "Edit Hatchet" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Edit Book" })).toBeVisible();
  await titleBox(page).fill("Hatchet (20th anniversary)");
  for (let i = 0; i < 11; i++) await page.getByRole("button", { name: "One more copy" }).click();
  await expect(copiesShown(page)).toHaveText("12");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(listedTitles(page)).toHaveText(["Hatchet (20th anniversary)", "The Odyssey"]);
  await expect(page.locator(".books .copies")).toHaveText(["× 12", "× 1"]);

  // Changing the ISBN to one already in the Box is refused.
  await page.getByRole("link", { name: "Edit The Odyssey" }).click();
  await isbnBox(page).fill(hatchet.isbn);
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("alert")).toContainText("already in this Box");
  await page.getByRole("link", { name: "Cancel" }).click();

  // Down to no copies is deleting the Book, so it asks.
  await page.getByRole("link", { name: "Edit The Odyssey" }).click();
  await page.getByRole("button", { name: "One fewer copy" }).click();
  const ask = page.getByRole("alertdialog", { name: "Are you sure?" });
  await expect(ask).toContainText("This deletes The Odyssey from Box 1");
  await page.getByRole("button", { name: "Keep it" }).click();
  await expect(ask).toBeHidden();
  await page.getByRole("button", { name: "Delete Book" }).click();
  await page.getByRole("button", { name: "Yes, delete it" }).click();
  await expect(page.getByRole("status")).toContainText("Deleted The Odyssey from Box 1.");
  await expect(listedTitles(page)).toHaveText(["Hatchet (20th anniversary)"]);
});

test("a Book in another Box is noted but not stopped", async ({ page }) => {
  await typeBook(page, { isbn: hatchet.isbn });
  await page.getByRole("link", { name: "All Boxes" }).click();
  await createCollection(page, "Box 2");
  await page.getByRole("button", { name: "Type an ISBN or title" }).click();
  await isbnBox(page).fill(hatchet.isbn);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(listedTitles(page)).toHaveText(["Hatchet"]);
});

test("rename a Box, add Notes, and delete it after an on-page question naming it", async ({ page }) => {
  await typeBook(page, { isbn: hatchet.isbn });
  await page.getByRole("link", { name: "Edit Box" }).click();
  await page.getByLabel("Box name").fill("Box 1 (fiction)");
  await page.getByLabel("Notes").fill("From the church drive");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Box 1 (fiction)" })).toBeVisible();
  await expect(page.locator(".kit-notes")).toHaveText("From the church drive");

  await page.getByRole("link", { name: "Edit Box" }).click();
  await page.getByRole("button", { name: "Delete Box" }).click();
  const ask = page.getByRole("alertdialog", { name: "Are you sure?" });
  await expect(ask).toContainText("Box 1 (fiction) and its 1 Book · 1 copy");
  await expect(ask).toContainText("never been exported");
  await page.getByRole("button", { name: "Yes, delete Box 1 (fiction)" }).click();
  await expect(page.getByRole("status")).toContainText("Deleted the Box Box 1 (fiction).");
  await expect(page.getByText("No Boxes yet")).toBeVisible();
});

test("two quick taps on the Book form's save buttons save both, without breaking", async ({ page }) => {
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.getByRole("button", { name: "Type an ISBN or title" }).click();
  await titleBox(page).fill("Quick One");
  // Save, then (before the screen changes) a new Title and Save & type next, as a fast double tap might.
  await page.evaluate(() => {
    const [next, save] = [...document.querySelectorAll(".stack-form .buttons button")];
    save.click();
    document.querySelector("#book-title").value = "Quick Two";
    next.click();
  });
  await page.goto("/#");
  await page.locator(".kits a").filter({ hasText: "Box 1" }).click();
  await expect(listedTitles(page)).toHaveText(["Quick One", "Quick Two"]);
  expect(errors).toEqual([]);
});
