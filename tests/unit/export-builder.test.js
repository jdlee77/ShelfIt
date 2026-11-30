// The Export builder: what goes in the workbook, and that the bytes are a real .xlsx.
// Run with TZ=UTC set by the test (see top) so local-time dates are predictable.
process.env.TZ = "UTC";
import { test } from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { InventoryRecord } from "../../src/inventory-record.js";
import { buildExport, encodeXlsx, exportFileName } from "../../src/export-builder.js";

const HATCHET = "9781416936473";
const ODYSSEY = "9780140449136";

/** A book sale: Box 1 with Hatchet (2 copies), The Odyssey and an untitled Book; an empty Box 2. */
function sampleRecord() {
  const record = new InventoryRecord();
  record.setPurpose("sale"); // Fields: Condition, Price, Category
  const [condition, price] = record.fields().map(f => f.id);
  const { collection: box } = record.createCollection("Box 1", "2026-11-20T16:00:00.000Z");
  record.addBook(box.id, { isbn: HATCHET, values: { [condition]: "Good", [price]: "2.00" },
    details: { title: "Hatchet", author: "Gary Paulsen", publisher: "Simon & Schuster", year: "2007" } }, "2026-11-30T17:05:00.000Z");
  record.scanIsbn(box.id, HATCHET, "2026-11-30T17:06:00.000Z");
  record.addBook(box.id, { isbn: "9780439023528" }, "2026-11-30T17:07:00.000Z"); // not looked up yet: untitled
  record.addBook(box.id, { isbn: ODYSSEY, details: { title: "The Odyssey", author: "Homer", year: "c. 2003" } },
    "2026-11-30T17:08:00.000Z");
  record.createCollection("Box 2", "2026-11-21T09:15:00.000Z");
  return record;
}

test("an Export has a Summary sheet first, then one sheet per Collection", () => {
  assert.deepEqual(buildExport(sampleRecord()).sheets.map(s => s.name), ["Summary", "Box 1", "Box 2"]);
});

test("the Summary lists each Collection (under the Purpose's word) with Books, total Copies and Notes", () => {
  const record = sampleRecord();
  record.setCollectionNotes(record.collections()[0].id, "Church drive");
  assert.deepEqual(buildExport(record).sheets[0].rows, [
    ["Box name", "Created", "Books", "Copies", "Notes"],
    ["Box 1", new Date("2026-11-20T16:00:00.000Z"), 3, 4, "Church drive"],
    ["Box 2", new Date("2026-11-21T09:15:00.000Z"), 0, 0, ""],
  ]);
});

test("a Collection sheet lists Books by Title, untitled last, with details, Copies, Fields and first scanned", () => {
  const sheet = buildExport(sampleRecord()).sheets[1];
  assert.deepEqual(sheet.rows, [
    ["ISBN", "Title", "Author", "Publisher", "Year", "Copies", "Condition", "Price", "Category", "First scanned"],
    [HATCHET, "Hatchet", "Gary Paulsen", "Simon & Schuster", 2007, 2, "Good", "2.00", "", new Date("2026-11-30T17:05:00.000Z")],
    [ODYSSEY, "The Odyssey", "Homer", "", "c. 2003", 1, "", "", "", new Date("2026-11-30T17:08:00.000Z")],
    ["9780439023528", "", "", "", "", 1, "", "", "", new Date("2026-11-30T17:07:00.000Z")],
  ]);
  assert.equal(sheet.headerRow, 0);
});

test("an Export of chosen Collections has only those, in the order they were created", () => {
  const record = sampleRecord();
  const { collection: third } = record.createCollection("Box 3", "2026-11-22T09:15:00.000Z");
  const [first] = record.collections();
  const sheets = buildExport(record, [third.id, first.id]).sheets;
  assert.deepEqual(sheets.map(s => s.name), ["Summary", "Box 1", "Box 3"]);
});

test("Notes go at the top of the sheet, one row per line without blank ones, then a blank row, then the table", () => {
  const record = sampleRecord();
  record.setCollectionNotes(record.collections()[0].id, "Fiction  \n\nFrom the church drive");
  const sheet = buildExport(record).sheets[1];
  assert.deepEqual(sheet.rows.slice(0, 4).map(r => r.slice(0, 2)), [["Fiction"], ["From the church drive"], [], ["ISBN", "Title"]]);
  assert.equal(sheet.headerRow, 3);
});

test("the file is named shelfit with the local date", () => {
  assert.equal(exportFileName(new Date(2026, 10, 30, 23, 59)), "shelfit-2026-11-30.xlsx");
  assert.equal(exportFileName(new Date(2027, 0, 3, 0, 1)), "shelfit-2027-01-03.xlsx");
});

test("in the workbook, ISBNs are text with every digit, Year and Copies are numbers, headers bold", async () => {
  const record = sampleRecord();
  record.setCollectionNotes(record.collections()[0].id, "Fiction\nShelf B");
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(encodeXlsx(buildExport(record)));
  const sheet = book.getWorksheet("Box 1");
  assert.equal(sheet.getCell("A1").value, "Fiction");
  assert.equal(sheet.getCell("A4").value, "ISBN");
  assert.equal(sheet.getCell("A4").font?.bold, true);
  assert.equal(sheet.getCell("A5").value, HATCHET);
  assert.equal(typeof sheet.getCell("A5").value, "string");
  assert.equal(sheet.getCell("E5").value, 2007);
  assert.equal(sheet.getCell("F5").value, 2);
  assert.deepEqual(sheet.getCell("J5").value, new Date("2026-11-30T17:05:00.000Z"));
  assert.match(sheet.getCell("J5").numFmt, /yyyy-mm-dd hh:mm/);
  const summary = book.getWorksheet("Summary");
  assert.equal(summary.getCell("B2").value instanceof Date, true);
  assert.equal(summary.getCell("E2").value, "Fiction\nShelf B");
  assert.equal(summary.getCell("E2").alignment?.wrapText, true);
});

test("text that looks like XML or a number is kept exactly as typed", async () => {
  const record = new InventoryRecord();
  const { collection } = record.createCollection("Odd & <Ends>", "2026-11-20T16:00:00.000Z");
  record.addBook(collection.id, { details: { title: "<b>Bold</b> & 0012" } }, "2026-11-30T17:05:00.000Z");
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(encodeXlsx(buildExport(record)));
  assert.equal(book.getWorksheet("Odd & <Ends>").getCell("B2").value, "<b>Bold</b> & 0012");
});

// The sheet names an Export gets for Collections with these names.
function sheetNamesFor(names, purpose = "other") {
  const record = new InventoryRecord();
  record.setPurpose(purpose);
  for (const name of names) record.createCollection(name, "2026-11-20T16:00:00.000Z");
  return buildExport(record).sheets.map(s => s.name);
}

test("sheet names lose the characters Excel forbids", () => {
  assert.deepEqual(sheetNamesFor(["Box: A/B [old]?*\\"]), ["Summary", "Box AB old"]);
});

test("sheet names are cut to Excel's 31-character limit", () => {
  assert.deepEqual(sheetNamesFor(["A".repeat(40)]), ["Summary", "A".repeat(31)]);
});

test("duplicate sheet names, including a Collection named Summary or History, get a numbered suffix", () => {
  assert.deepEqual(
    sheetNamesFor(["Fiction", "fiction", "Summary", "history", "B".repeat(35), "B".repeat(31)]),
    ["Summary", "Fiction", "fiction (2)", "Summary (2)", "history (2)", "B".repeat(31), "B".repeat(27) + " (2)"],
  );
});

test("a name that cleans to nothing gets the Purpose's word as its sheet name", () => {
  assert.deepEqual(sheetNamesFor(["[]", "'Quoted'"]), ["Summary", "Collection", "Quoted"]);
  assert.deepEqual(sheetNamesFor(["[]", "??"], "sale"), ["Summary", "Box", "Box (2)"]);
});

// ---- Loans in the Export ------------------------------------------------------------------

/** A classroom shelf with Hatchet (2 copies, one lent to Sam) and The Odyssey (lent and returned by Ana). */
function classroomWithLoans() {
  const record = new InventoryRecord();
  record.setPurpose("classroom");
  const { collection: shelf } = record.createCollection("Shelf A", "2026-11-20T16:00:00.000Z");
  const { book: hatchet } = record.addBook(shelf.id, { isbn: HATCHET, details: { title: "Hatchet" } }, "2026-11-30T17:00:00.000Z");
  record.setCopies(shelf.id, hatchet.id, 2);
  record.addBook(shelf.id, { isbn: ODYSSEY, details: { title: "The Odyssey" } }, "2026-11-30T17:01:00.000Z");
  const { borrower: sam } = record.addBorrower({ name: "Sam", phone: "555 0100", email: "sam@example.org" });
  const { borrower: ana } = record.addBorrower({ name: "Ana" });
  record.lend(sam.id, HATCHET, "2026-12-01T17:00:00.000Z");
  const { loan } = record.lend(ana.id, ODYSSEY, "2026-12-01T18:00:00.000Z");
  record.returnLoan(loan.id, "2026-12-05T17:00:00.000Z");
  return record;
}

test("with Loans on, each Collection sheet has an On loan column after Copies", () => {
  const [, sheet] = buildExport(classroomWithLoans()).sheets;
  assert.deepEqual(sheet.rows.map(r => r.slice(0, 7)), [
    ["ISBN", "Title", "Author", "Publisher", "Year", "Copies", "On loan"],
    [HATCHET, "Hatchet", "", "", "", 2, 1],
    [ODYSSEY, "The Odyssey", "", "", "", 1, 0],
  ]);
});

test("a Loans sheet comes last, with every current and past Loan, by Borrower name only", () => {
  const sheets = buildExport(classroomWithLoans()).sheets;
  assert.deepEqual(sheets.map(s => s.name), ["Summary", "Shelf A", "Loans"]);
  assert.deepEqual(sheets[2].rows, [
    ["Title", "ISBN", "Class set", "Borrower", "Lent", "Due", "Returned"],
    ["Hatchet", HATCHET, "Shelf A", "Sam", new Date("2026-12-01T17:00:00.000Z"), new Date("2026-12-15T17:00:00.000Z"), ""],
    ["The Odyssey", ODYSSEY, "Shelf A", "Ana", new Date("2026-12-01T18:00:00.000Z"), new Date("2026-12-15T18:00:00.000Z"),
      new Date("2026-12-05T17:00:00.000Z")],
  ]);
  assert.doesNotMatch(JSON.stringify(sheets), /555 0100|sam@example\.org/, "no contact details");
});

test("without Loans there's no On loan column and no Loans sheet; a Collection can't be called Loans", () => {
  assert.equal(buildExport(sampleRecord()).sheets.some(s => s.name === "Loans"), false);
  assert.equal(buildExport(sampleRecord()).sheets[1].rows[0].includes("On loan"), false);
  const record = classroomWithLoans();
  record.createCollection("loans", "2026-11-20T16:00:00.000Z");
  assert.deepEqual(buildExport(record).sheets.map(s => s.name), ["Summary", "Shelf A", "loans (2)", "Loans"]);
});
