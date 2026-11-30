// Lending copies to Borrowers and taking them back, the way a person would at a classroom desk.
import { test, expect } from "@playwright/test";
import {
  FAKE_CAMERA_ARGS, book, barcodePicture, fakeBookDatabases, start, createCollection, typeBook, listedTitles,
  downloadExport, openWorkbook, sheetRows,
} from "./helpers.js";

test.use({ launchOptions: { args: FAKE_CAMERA_ARGS } });

const hatchet = book("Hatchet");
const odyssey = book("The Odyssey");
// Times are Pacific (the browser's time zone in playwright.config.js).
const at = (day, h = 9) => new Date(`2026-12-${String(day).padStart(2, "0")}T${String(h).padStart(2, "0")}:00:00-08:00`);
const deskIsbn = page => page.getByLabel("Or type the ISBN");
const notice = page => page.locator(".notice[role=status]");

/** A classroom with Shelf A holding Hatchet (2 copies) and The Odyssey, back on the main screen. */
async function classroom(page, context) {
  await fakeBookDatabases(context);
  await page.clock.setFixedTime(at(1));
  await start(page, "Classroom or school set");
  await createCollection(page, "Shelf A");
  await typeBook(page, { isbn: hatchet.isbn });
  await expect(listedTitles(page)).toHaveText(["Hatchet"]);
  await typeBook(page, { isbn: odyssey.isbn });
  await expect(listedTitles(page)).toHaveText(["Hatchet", "The Odyssey"]);
  await page.getByRole("link", { name: "Edit Hatchet" }).click();
  await page.getByRole("button", { name: "One more copy" }).click();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.locator(".books .copies")).toHaveText(["× 2", "× 1"]);
  await page.getByRole("link", { name: "All Class sets" }).click();
}

/** From the main screen, open the lending desk for a Borrower (adding them if new). */
async function lendTo(page, name, { isNew = false } = {}) {
  await page.getByRole("link", { name: "Loans", exact: true }).click();
  await page.getByRole("link", { name: "Lend", exact: true }).click();
  if (isNew) {
    await page.getByLabel("Someone new").fill(name);
    await page.getByRole("button", { name: "Add and lend" }).click();
  } else {
    await page.getByRole("link", { name: new RegExp(`^${name}`) }).click();
  }
  await expect(page.getByRole("heading", { level: 1, name: `Lend to ${name}` })).toBeVisible();
}

async function typeAtDesk(page, isbn, button) {
  await deskIsbn(page).fill(isbn);
  await page.getByRole("button", { name: button, exact: true }).click();
}

test("lend books to a new Borrower by scanning, with Undo; the main screen counts them", async ({ page, context }) => {
  await classroom(page, context);
  await expect(page.getByRole("link", { name: "Loans", exact: true })).toBeVisible();
  await lendTo(page, "Sam", { isNew: true });

  await page.getByLabel("Take a photo").setInputFiles(barcodePicture(hatchet.isbn));
  await expect(notice(page)).toContainText("Lent Hatchet to Sam · due Dec 15, 2026.");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(notice(page)).toContainText("Undone.");
  await page.getByLabel("Take a photo").setInputFiles(barcodePicture(hatchet.isbn));
  await expect(notice(page)).toContainText("Lent Hatchet to Sam");
  await typeAtDesk(page, odyssey.isbn, "Lend");
  await expect(notice(page)).toContainText("Lent The Odyssey to Sam");
  await page.getByRole("link", { name: "Done" }).click();

  await expect(page.getByRole("heading", { level: 1, name: "Loans" })).toBeVisible();
  await expect(page.getByText("2 on loan")).toBeVisible();
  await expect(page.locator(".loan .title")).toHaveText(["Hatchet", "The Odyssey"]);
  await page.getByRole("link", { name: "All Class sets" }).click();
  await expect(page.getByRole("link", { name: "2 on loan" })).toBeVisible();

  // A Book's screen shows copies in and out; the Box shows how many are on loan.
  await page.locator(".kits a").filter({ hasText: "Shelf A" }).click();
  await expect(page.locator(".books .when").first()).toContainText("1 on loan");
  await page.getByRole("link", { name: "Edit Hatchet" }).click();
  await expect(page.locator(".copies-line")).toHaveText("2 copies · 1 on loan · 1 in");
});

test("every copy out is refused; a book not in the inventory can be added and lent", async ({ page, context }) => {
  await classroom(page, context);
  await lendTo(page, "Sam", { isNew: true });
  await typeAtDesk(page, odyssey.isbn, "Lend");
  await expect(notice(page)).toContainText("Lent The Odyssey to Sam");
  await typeAtDesk(page, odyssey.isbn, "Lend");
  await expect(page.getByRole("alert")).toContainText("The only copy of The Odyssey is on loan.");

  await typeAtDesk(page, book("The Hunger Games").isbn, "Lend");
  const panel = page.locator(".problem");
  await expect(panel).toContainText("isn't in your inventory. Add it and lend it?");
  await page.getByRole("button", { name: "Add it and lend it" }).click();
  await expect(notice(page)).toContainText("to Sam · due");
  await page.getByRole("link", { name: "Done" }).click();
  await expect(page.locator(".loan .title")).toHaveCount(2);
  await page.getByRole("link", { name: "All Class sets" }).click();
  await page.locator(".kits a").filter({ hasText: "Shelf A" }).click();
  await expect(listedTitles(page)).toHaveText(["Hatchet", "The Odyssey", "The Hunger Games"]);
});

test("the same book in two Class sets: shelfit asks which it's from", async ({ page, context }) => {
  await classroom(page, context);
  await createCollection(page, "Shelf B");
  await typeBook(page, { isbn: odyssey.isbn });
  await expect(listedTitles(page)).toHaveText(["The Odyssey"]);
  await page.getByRole("link", { name: "All Class sets" }).click();
  await lendTo(page, "Ana", { isNew: true });
  await typeAtDesk(page, odyssey.isbn, "Lend");
  await expect(page.locator(".problem")).toContainText("Which one is it from?");
  await page.getByRole("button", { name: "Shelf B" }).click();
  await expect(notice(page)).toContainText("Lent The Odyssey to Ana");
});

test("return books by scanning; when two people have copies, choose whose", async ({ page, context }) => {
  await classroom(page, context);
  await lendTo(page, "Sam", { isNew: true });
  await typeAtDesk(page, hatchet.isbn, "Lend");
  await expect(notice(page)).toContainText("Lent Hatchet to Sam");
  await typeAtDesk(page, odyssey.isbn, "Lend");
  await expect(notice(page)).toContainText("Lent The Odyssey");
  await page.getByRole("link", { name: "Choose someone else" }).click();
  await page.getByLabel("Someone new").fill("Ana");
  await page.getByRole("button", { name: "Add and lend" }).click();
  await typeAtDesk(page, hatchet.isbn, "Lend");
  await expect(notice(page)).toContainText("Lent Hatchet to Ana");
  await page.getByRole("link", { name: "Done" }).click();

  await page.getByRole("link", { name: "Return", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Return books" })).toBeVisible();
  await page.getByLabel("Take a photo").setInputFiles(barcodePicture(odyssey.isbn));
  await expect(notice(page)).toContainText("Returned The Odyssey from Sam.");
  await typeAtDesk(page, hatchet.isbn, "Return");
  await expect(page.locator(".problem")).toContainText("More than one person has a copy of Hatchet");
  await page.getByRole("button", { name: /^Ana/ }).click();
  await expect(notice(page)).toContainText("Returned Hatchet from Ana.");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(notice(page)).toContainText("Undone.");
  await page.getByRole("link", { name: "Done" }).click();
  await expect(page.locator(".loan")).toHaveCount(2); // Sam and Ana each have Hatchet

  // Returning straight from the Loans list, without scanning.
  await page.locator(".loan").filter({ hasText: "Sam" }).getByRole("button", { name: "Return" }).click();
  await expect(notice(page)).toContainText("Returned Hatchet from Sam.");
  await expect(page.getByText("1 on loan")).toBeVisible();
});

test("overdue Loans come first, with reminders by text or email; a Due date can be changed", async ({ page, context }) => {
  await classroom(page, context);
  await lendTo(page, "Sam", { isNew: true });
  await typeAtDesk(page, odyssey.isbn, "Lend");
  await expect(notice(page)).toContainText("due Dec 15, 2026");
  await page.getByRole("link", { name: "Done" }).click();
  await page.getByRole("link", { name: "Sam" }).first().click();
  await page.getByLabel("Phone").fill("+1 555 0100");
  await page.getByLabel("Email").fill("sam@example.org");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(notice(page)).toContainText("Saved.");

  await page.clock.setFixedTime(at(20));
  await page.goto("/#");
  await expect(page.getByRole("link", { name: "1 on loan · 1 overdue" })).toBeVisible();
  await page.getByRole("link", { name: "1 on loan · 1 overdue" }).click();
  const loan = page.locator(".loan").first();
  await expect(loan).toContainText("Overdue since Dec 15, 2026");
  const text = loan.getByRole("link", { name: "Send a reminder by text" });
  await expect(text).toHaveAttribute("href", /^sms:\+15550100\?&body=Hi%20Sam%2C%20just%20a%20reminder%20that%20The%20Odyssey%20was%20due%20back%20on%20Dec%2015%2C%202026/);
  await expect(loan.getByRole("link", { name: "Send a reminder by email" })).toHaveAttribute("href", /^mailto:sam@example\.org\?subject=Due%20back%3A%20The%20Odyssey/);

  // Give Sam more time: no longer overdue.
  await page.getByRole("link", { name: "Sam" }).first().click();
  await page.getByLabel("Due").fill("2027-01-10");
  await expect(notice(page)).toContainText("The Odyssey is now due Jan 10, 2027.");
  await page.goto("/#");
  await expect(page.getByRole("link", { name: "1 on loan" })).toBeVisible();
});

test("lend a copy from a Book's screen; its history shows after it comes back", async ({ page, context }) => {
  await classroom(page, context);
  await page.locator(".kits a").filter({ hasText: "Shelf A" }).click();
  await page.getByRole("link", { name: "Edit The Odyssey" }).click();
  await expect(page.locator(".copies-line")).toHaveText("1 copy · 0 on loan · 1 in");
  await page.getByLabel("Lend a copy to").selectOption({ label: "Someone new…" });
  await page.getByPlaceholder("Their name").fill("Priya");
  await page.getByRole("button", { name: "Lend a copy" }).click();
  await expect(notice(page)).toContainText("Lent The Odyssey to Priya");
  await expect(page.locator(".copies-line")).toHaveText("1 copy · 1 on loan · 0 in");
  await expect(page.getByRole("button", { name: "Lend a copy" })).toHaveCount(0); // none in

  await page.clock.setFixedTime(at(5));
  await page.locator(".loan").getByRole("button", { name: "Return" }).click();
  await expect(page.locator(".history")).toContainText("Priya");
  await expect(page.locator(".history")).toContainText("Dec 1, 2026 – Dec 5, 2026");
});

test("books out protect their Book, Class set and Borrower, and keep Loans on", async ({ page, context }) => {
  await classroom(page, context);
  await lendTo(page, "Sam", { isNew: true });
  await typeAtDesk(page, odyssey.isbn, "Lend");
  await expect(notice(page)).toContainText("Lent The Odyssey");

  await page.goto("/#");
  await page.locator(".kits a").filter({ hasText: "Shelf A" }).click();
  await page.getByRole("link", { name: "Edit The Odyssey" }).click();
  await page.getByRole("button", { name: "Delete Book" }).click();
  await page.getByRole("button", { name: "Yes, delete it" }).click();
  await expect(page.getByRole("alert")).toContainText("1 copy is on loan (to Sam). Return it first.");

  await page.goto("/#settings");
  await page.getByLabel("Lend books to Borrowers").click(); // trying to turn Loans off
  await expect(page.getByRole("alert")).toContainText("Loans stay on until they're returned.");
  await expect(page.getByLabel("Lend books to Borrowers")).toBeChecked();

  await page.goto("/#loans");
  await page.getByRole("link", { name: "Sam" }).first().click();
  await page.getByRole("button", { name: "Delete Borrower" }).click();
  await page.getByRole("button", { name: "Yes, delete Sam" }).click();
  await expect(page.getByRole("alert")).toContainText("Sam has 1 copy out. Return it first.");
});

test("the Export has an On loan column and a Loans sheet, without contact details", async ({ page, context }) => {
  await classroom(page, context);
  await lendTo(page, "Sam", { isNew: true });
  await typeAtDesk(page, hatchet.isbn, "Lend");
  await expect(notice(page)).toContainText("Lent Hatchet");
  await page.getByRole("link", { name: "Done" }).click();
  const workbook = await openWorkbook(await downloadExport(page));
  expect(workbook.worksheets.map(s => s.name)).toEqual(["Summary", "Shelf A", "Loans"]);
  expect(sheetRows(workbook.getWorksheet("Shelf A")).map(r => r.slice(0, 7))).toEqual([
    ["ISBN", "Title", "Author", "Publisher", "Year", "Copies", "On loan"],
    [hatchet.isbn, "Hatchet", "Gary Paulsen", "Test Press", 2001, 2, 1],
    [odyssey.isbn, "The Odyssey", "Homer", "Test Press", 2001, 1, 0],
  ]);
  expect(sheetRows(workbook.getWorksheet("Loans")).map(r => r.slice(0, 4))).toEqual([
    ["Title", "ISBN", "Class set", "Borrower"],
    ["Hatchet", hatchet.isbn, "Shelf A", "Sam"],
  ]);
});

test("a book sale has no Loans until they're turned on in Settings", async ({ page, context }) => {
  await fakeBookDatabases(context);
  await start(page);
  await expect(page.getByRole("link", { name: "Loans", exact: true })).toHaveCount(0);
  await page.goto("/#settings");
  await expect(page.getByLabel("Lend books to Borrowers")).not.toBeChecked();
  await page.getByLabel("Lend books to Borrowers").check();
  await expect(notice(page)).toContainText("Loans are on.");
  await page.getByLabel("Default loan period (days)").fill("21");
  await page.getByLabel("Default loan period (days)").press("Enter");
  await page.getByLabel("Default loan period (days)").blur();
  await expect(notice(page)).toContainText("due back after 21 days");
  await page.goto("/#");
  await expect(page.getByRole("link", { name: "Loans", exact: true })).toBeVisible();
});
