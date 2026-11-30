// Lookup without signal, catching up later, and books neither database knows.
import { test, expect } from "@playwright/test";
import { book, fakeBookDatabases, start, createCollection, typeBook, titleBox, isbnBox, listedTitles } from "./helpers.js";

const hatchet = book("Hatchet");
const odyssey = book("The Odyssey");

test("with no signal a Book is saved with its ISBN, then looked up when there's signal", async ({ page, context }) => {
  await fakeBookDatabases(context, { offline: true });
  await start(page);
  await createCollection(page, "Box 1");
  await page.getByRole("button", { name: "Type an ISBN or title" }).click();
  await isbnBox(page).fill(hatchet.isbn);
  await expect(page.getByText("Couldn't reach the book databases")).toBeVisible();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(listedTitles(page)).toHaveText(["Not looked up yet"]);
  await expect(page.getByRole("button", { name: "Look up missing titles (1)" })).toBeVisible();

  // Signal comes back: the button looks it up and says how it went.
  await context.unrouteAll();
  await fakeBookDatabases(context);
  await page.getByRole("button", { name: "Look up missing titles (1)" }).click();
  await expect(page.getByRole("status")).toContainText("Found 1 title.");
  await expect(listedTitles(page)).toHaveText(["Hatchet"]);
  await expect(page.getByRole("button", { name: /Look up missing titles/ })).toHaveCount(0);
});

test("Books waiting for Lookup are looked up by themselves when the phone comes back online", async ({ page, context }) => {
  await fakeBookDatabases(context, { offline: true });
  await start(page);
  await createCollection(page, "Box 1");
  await typeBook(page, { isbn: odyssey.isbn });
  await expect(listedTitles(page)).toHaveText(["Not looked up yet"]);

  await context.unrouteAll();
  await fakeBookDatabases(context);
  await context.setOffline(true);
  await context.setOffline(false); // the browser's "online" event
  await expect(listedTitles(page)).toHaveText(["The Odyssey"]);
});

test("a Book neither database knows says so; its Title can be typed later", async ({ page, context }) => {
  await fakeBookDatabases(context, { known: {} });
  await start(page);
  await createCollection(page, "Box 1");
  await page.getByRole("button", { name: "Type an ISBN or title" }).click();
  await isbnBox(page).fill(hatchet.isbn);
  await expect(page.getByText("Not found: type the Title.")).toBeVisible();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(listedTitles(page)).toHaveText(["Title not found: tap to type it"]);

  await page.getByRole("link", { name: `Edit ISBN ${hatchet.isbn}` }).click();
  await expect(page.getByText("Not found in the book databases")).toBeVisible();
  await titleBox(page).fill("Hatchet");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(listedTitles(page)).toHaveText(["Hatchet"]);
});

test("Lookup never overwrites what was typed", async ({ page, context }) => {
  await fakeBookDatabases(context);
  await start(page);
  await createCollection(page, "Box 1");
  await page.getByRole("button", { name: "Type an ISBN or title" }).click();
  await titleBox(page).fill("Hatchet (signed copy)");
  await isbnBox(page).fill(hatchet.isbn);
  await expect(page.getByRole("textbox", { name: "Author" })).toHaveValue("Gary Paulsen");
  await expect(titleBox(page)).toHaveValue("Hatchet (signed copy)");
});

test("a Book saved before its Lookup answers is looked up straight after", async ({ page, context }) => {
  // Slow book databases: the Book is saved before the answer arrives.
  const cors = { "Access-Control-Allow-Origin": "*" };
  await context.route("https://openlibrary.org/**", async route => {
    await new Promise(r => setTimeout(r, 1500));
    await route.fulfill({ json: { [`ISBN:${hatchet.isbn}`]: { title: "Hatchet", authors: [{ name: hatchet.author }] } }, headers: cors }).catch(() => {});
  });
  await context.route("https://www.googleapis.com/**", route => route.fulfill({ json: { totalItems: 0 }, headers: cors }));
  await start(page);
  await createCollection(page, "Box 1");
  await page.getByRole("button", { name: "Type an ISBN or title" }).click();
  await isbnBox(page).fill(hatchet.isbn);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("link", { name: "Edit Hatchet" })).toBeVisible({ timeout: 10000 });
});
