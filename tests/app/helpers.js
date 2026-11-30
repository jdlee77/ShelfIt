// Steps and checks shared by the app tests.
import { expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const fixtures = join(new URL(".", import.meta.url).pathname, "..", "fixtures");
/** Real books with an ISBN barcode picture each: { isbn, title, author }. */
export const BOOKS = JSON.parse(readFileSync(join(fixtures, "books.json"), "utf8"));
export const book = title => BOOKS.find(b => b.title === title);
export const barcodePicture = isbn => join(fixtures, "books", `${isbn}.png`);
export const notIsbnPicture = join(fixtures, "codes", "EAN13-4006381333931.png");

export const FAKE_CAMERA_ARGS = ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"];

/**
 * Answer the app's Lookups with stand-in book databases, so no test reaches the real ones.
 * known: { isbn: { title, author, publisher, year } } answered by Open Library; others are unknown
 * to both. offline: answer nothing, as with no signal. Returns the ISBNs looked up, in order.
 */
export async function fakeBookDatabases(context, { known = defaultKnown(), offline = false } = {}) {
  const asked = [];
  const cors = { "Access-Control-Allow-Origin": "*" };
  await context.route("https://openlibrary.org/**", route => {
    const isbn = new URL(route.request().url()).searchParams.get("bibkeys").replace("ISBN:", "");
    asked.push(isbn);
    if (offline) return route.abort("internetdisconnected");
    const b = known[isbn];
    const body = b ? { [`ISBN:${isbn}`]: { title: b.title, authors: [{ name: b.author }], publishers: b.publisher ? [{ name: b.publisher }] : [], publish_date: b.year ?? "" } } : {};
    return route.fulfill({ json: body, headers: cors });
  });
  await context.route("https://www.googleapis.com/**", route =>
    offline ? route.abort("internetdisconnected") : route.fulfill({ json: { totalItems: 0 }, headers: cors }));
  return asked;
}
const defaultKnown = () => Object.fromEntries(BOOKS.map(b => [b.isbn, { ...b, publisher: "Test Press", year: "2001" }]));

/** Open shelfit for the first time and choose a Purpose (a book sale unless told otherwise). */
export async function start(page, purpose = "Donation drive or book sale") {
  await page.goto("/");
  await page.getByRole("button", { name: new RegExp(`^${purpose.replace(/[?()]/g, "\\$&")}`) }).click();
  await expect(page.getByLabel(/ name$/)).toBeVisible();
}

/** Create a Collection (named with the Purpose's word) and open it. */
export async function createCollection(page, name) {
  await page.getByLabel(/ name$/).fill(name);
  await page.getByRole("button", { name: /^Create / }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
}

export const isbnBox = page => page.getByRole("textbox", { name: "ISBN" });
export const titleBox = page => page.getByRole("textbox", { name: "Title", exact: true });
/** The titles shown in an open Collection, in scan order. */
export const listedTitles = page => page.locator(".books .title");

/** Type an ISBN (or a Title) in from an open Collection and save. */
export async function typeBook(page, { isbn = "", title = "" }, button = "Save") {
  // From a Collection, open the Book form; if it's already open (after Save & type next), carry on.
  const typeButton = page.getByRole("button", { name: "Type an ISBN or title" });
  await expect(typeButton.or(isbnBox(page))).toBeVisible();
  if (await typeButton.isVisible()) await typeButton.click();
  if (isbn) await isbnBox(page).fill(isbn);
  if (title) await titleBox(page).fill(title);
  await page.getByRole("button", { name: button, exact: true }).click();
}

/** Go from the main screen to Export, untick the Collections in leaveOut, tap Export, and return the download. */
export async function downloadExport(page, { leaveOut = [] } = {}) {
  await page.goto("/#");
  await page.getByRole("button", { name: "Export" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Export" })).toBeVisible();
  for (const name of leaveOut) await page.getByRole("checkbox", { name: new RegExp(`^${name}\\b`) }).uncheck();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export" }).click(),
  ]);
  // Wait for the app to record the Export and go back to the main screen, so the next step can't race it.
  await expect(page.getByRole("status")).toContainText(`Downloaded ${download.suggestedFilename()}`);
  return download;
}

/** Open a downloaded workbook with ExcelJS. */
export async function openWorkbook(download) {
  const { default: ExcelJS } = await import("exceljs");
  const book = new ExcelJS.Workbook();
  await book.xlsx.readFile(await download.path());
  return book;
}

/** A sheet's rows as arrays of cell values, blank cells as null. */
export function sheetRows(sheet) {
  const width = sheet.columnCount;
  const rows = [];
  sheet.eachRow({ includeEmpty: true }, row => {
    rows.push(Array.from({ length: width }, (_, i) => row.getCell(i + 1).value ?? null));
  });
  return rows;
}
