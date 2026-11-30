// The full Export: choose Boxes, Share (or download where there's no Share), and export status.
import { test, expect } from "@playwright/test";
import { book, fakeBookDatabases, start, createCollection, typeBook, downloadExport, openWorkbook, sheetRows } from "./helpers.js";
import ExcelJS from "exceljs";

// Times are Pacific (the browser's time zone in playwright.config.js).
const at = (h, m) => new Date(`2026-11-26T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00-08:00`);

/** Three Boxes for a book sale, each with one Book, then back on the main screen. */
async function threeBoxes(page, context) {
  await fakeBookDatabases(context);
  await start(page);
  for (const [name, title] of [["Fiction", "Hatchet"], ["Kids", "The Hunger Games"], ["Classics", "The Odyssey"]]) {
    await createCollection(page, name);
    await typeBook(page, { isbn: book(title).isbn });
    await expect(page.getByRole("link", { name: `Edit ${title}` })).toBeVisible();
    await page.getByRole("link", { name: "All Boxes" }).click();
  }
}

const kitRow = (page, name) => page.locator(".kits li").filter({ hasText: new RegExp(`^${name}`) });
const reminder = page => page.locator(".reminder");

test("leave one Box out: the workbook has only the ticked Boxes, and their status updates", async ({ page, context }) => {
  await page.clock.setFixedTime(at(9, 0));
  await threeBoxes(page, context);
  for (const name of ["Fiction", "Kids", "Classics"]) await expect(kitRow(page, name)).toContainText("Not exported yet");
  await expect(reminder(page)).toContainText("3 Boxes not exported yet or changed since export");

  // Every Box is ticked to start with.
  await page.getByRole("button", { name: "Export" }).click();
  await expect(page.getByRole("checkbox")).toHaveCount(3);
  for (const box of await page.getByRole("checkbox").all()) await expect(box).toBeChecked();
  await expect(page.getByText("3 of 3 Boxes ticked.")).toBeVisible();

  await page.clock.setFixedTime(at(10, 15));
  const download = await downloadExport(page, { leaveOut: ["Kids"] });
  expect(download.suggestedFilename()).toBe("shelfit-2026-11-26.xlsx");
  const workbook = await openWorkbook(download);
  expect(workbook.worksheets.map(s => s.name)).toEqual(["Summary", "Fiction", "Classics"]);
  expect(sheetRows(workbook.getWorksheet("Summary")).map(r => r[0])).toEqual(["Box name", "Fiction", "Classics"]);

  // Back on the main screen: the exported Boxes say so, the one left out doesn't.
  await expect(page.getByRole("status")).toContainText("Downloaded shelfit-2026-11-26.xlsx with 2 Boxes");
  await expect(kitRow(page, "Fiction")).toContainText("Exported Nov 26, 2026, 10:15 AM");
  await expect(kitRow(page, "Classics")).toContainText("Exported Nov 26, 2026, 10:15 AM");
  await expect(kitRow(page, "Kids")).toContainText("Not exported yet");
  await expect(reminder(page)).toContainText("1 Box not exported yet or changed since export");

  // Editing an exported Box makes it "Changed since export"; it survives a reload.
  await page.locator(".kits a").filter({ hasText: "Fiction" }).click();
  await typeBook(page, { isbn: book("To Kill a Mockingbird").isbn });
  await expect(page.getByRole("link", { name: "Edit To Kill a Mockingbird" })).toBeVisible();
  await page.getByRole("link", { name: "All Boxes" }).click();
  await expect(kitRow(page, "Fiction")).toContainText("Changed since export");
  await expect(reminder(page)).toContainText("2 Boxes not exported yet or changed since export");
  await page.reload();
  await expect(kitRow(page, "Fiction")).toContainText("Changed since export");

  // Exporting everything clears the reminder.
  await downloadExport(page);
  await expect(page.getByRole("status")).toContainText("with 3 Boxes");
  await expect(reminder(page)).toHaveCount(0);
});

test("Export can't be tapped with no Boxes ticked", async ({ page, context }) => {
  await threeBoxes(page, context);
  await page.getByRole("button", { name: "Export" }).click();
  await expect(page.getByRole("checkbox")).toHaveCount(3);
  for (const box of await page.getByRole("checkbox").all()) await box.uncheck();
  await expect(page.getByText("0 of 3 Boxes ticked.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Export" })).toBeDisabled();
});

test("where the phone has a Share menu, Export shares the .xlsx file instead of downloading", async ({ page, context }) => {
  // Stand in for a phone's Share menu: accept files, and keep what was shared.
  await page.addInitScript(() => {
    navigator.canShare = data => Array.isArray(data?.files) && data.files.length > 0;
    navigator.share = async data => {
      const file = data.files[0];
      window.__shared = { name: file.name, type: file.type, bytes: [...new Uint8Array(await file.arrayBuffer())] };
    };
  });
  let downloaded = false;
  page.on("download", () => { downloaded = true; });
  await page.clock.setFixedTime(at(11, 0));
  await threeBoxes(page, context);
  await page.getByRole("button", { name: "Export" }).click();
  await page.getByRole("checkbox", { name: /^Classics\b/ }).uncheck();
  await page.getByRole("button", { name: "Export" }).click();
  await expect(page.getByRole("status")).toContainText("Shared shelfit-2026-11-26.xlsx with 2 Boxes");

  const shared = await page.evaluate(() => window.__shared);
  expect(shared.name).toBe("shelfit-2026-11-26.xlsx");
  expect(shared.type).toBe("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(Buffer.from(shared.bytes));
  expect(workbook.worksheets.map(s => s.name)).toEqual(["Summary", "Fiction", "Kids"]);
  expect(downloaded).toBe(false);
  await expect(kitRow(page, "Classics")).toContainText("Not exported yet");
});

test("closing the Share menu sends nothing and marks nothing exported", async ({ page, context }) => {
  await page.addInitScript(() => {
    navigator.canShare = () => true;
    navigator.share = async () => { throw new DOMException("Share canceled", "AbortError"); };
  });
  await threeBoxes(page, context);
  await page.getByRole("button", { name: "Export" }).click();
  await page.getByRole("button", { name: "Export" }).click();
  await expect(page.getByRole("status")).toContainText("nothing was sent");
  await page.getByRole("link", { name: "All Boxes" }).click();
  await expect(kitRow(page, "Fiction")).toContainText("Not exported yet");
});

test("deleting a Box warns when it was never exported or has changed since", async ({ page, context }) => {
  await threeBoxes(page, context);
  const askToDelete = async name => {
    await page.goto("/#");
    await page.locator(".kits a").filter({ hasText: name }).click();
    await page.getByRole("link", { name: "Edit Box" }).click();
    await page.getByRole("button", { name: "Delete Box" }).click();
    return page.getByRole("alertdialog", { name: "Are you sure?" });
  };

  await expect(await askToDelete("Fiction")).toContainText("never been exported");

  await downloadExport(page);
  const ask = await askToDelete("Fiction");
  await expect(ask).toContainText("Fiction and its 1 Book · 1 copy");
  await expect(ask).not.toContainText("never been exported");
  await expect(ask).not.toContainText("changed since");

  await page.getByRole("button", { name: "Keep it" }).click();
  await page.getByLabel("Notes").fill("Shelf B2");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.locator(".kit-notes")).toHaveText("Shelf B2");
  await expect(await askToDelete("Fiction")).toContainText("changed since its last Export");
});

test("while the Share menu is open, Export can't be tapped again", async ({ page, context }) => {
  // A Share menu that stays open until the test closes it.
  await page.addInitScript(() => {
    navigator.canShare = () => true;
    navigator.share = () => new Promise(resolve => { window.__closeShare = resolve; });
  });
  await threeBoxes(page, context);
  await page.getByRole("button", { name: "Export" }).click();
  const exportButton = page.getByRole("button", { name: "Export" });
  await exportButton.click();
  await expect(exportButton).toBeDisabled();
  await page.evaluate(() => window.__closeShare());
  await expect(page.getByRole("status")).toContainText("Shared shelfit-");
});

test("when Share refuses the file, nothing is marked sent until Download instead is tapped", async ({ page, context }) => {
  await page.addInitScript(() => {
    navigator.canShare = () => true;
    navigator.share = async () => { throw new DOMException("Not allowed", "NotAllowedError"); };
  });
  let downloads = 0;
  page.on("download", () => { downloads++; });
  await threeBoxes(page, context);
  await page.getByRole("button", { name: "Export" }).click();
  await page.getByRole("button", { name: "Export" }).click();
  await expect(page.getByRole("alert")).toContainText("Share couldn't send the file");
  expect(downloads).toBe(0); // no download behind the user's back

  // Cancel: still nothing sent.
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("link", { name: "All Boxes" }).click();
  await expect(kitRow(page, "Fiction")).toContainText("Not exported yet");

  // Download instead: a fresh tap downloads the file, and only then are the Boxes marked.
  await page.getByRole("button", { name: "Export" }).click();
  await page.getByRole("button", { name: "Export" }).click();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download instead" }).click(),
  ]);
  const workbook = await openWorkbook(download);
  expect(workbook.worksheets.map(s => s.name)).toEqual(["Summary", "Fiction", "Kids", "Classics"]);
  await expect(page.getByRole("status")).toContainText("Downloaded shelfit-");
  await expect(kitRow(page, "Fiction")).toContainText("Exported");
});

test("if the phone can't record the Export, the Boxes don't look sent", async ({ page, context }) => {
  await threeBoxes(page, context);
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = function () { throw new DOMException("Storage is full", "QuotaExceededError"); };
  });
  await page.getByRole("button", { name: "Export" }).click();
  await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export" }).click()]);
  await expect(page.getByRole("alert")).toContainText("couldn't record that");
  await page.getByRole("link", { name: "All Boxes" }).click();
  await expect(kitRow(page, "Fiction")).toContainText("Not exported yet");
  await expect(reminder(page)).toContainText("3 Boxes");
});
