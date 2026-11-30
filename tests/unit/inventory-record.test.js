// The Inventory record's rules for Collections, Books, Copies, Lookup, the Purpose and export status.
import { test } from "node:test";
import assert from "node:assert/strict";
import { InventoryRecord } from "../../src/inventory-record.js";

const T = n => `2026-11-30T17:${String(n).padStart(2, "0")}:00.000Z`;
const HATCHET = "9781416936473";
const ODYSSEY = "9780140449136";
const HATCHET_DETAILS = { title: "Hatchet", author: "Gary Paulsen", publisher: "Simon & Schuster", year: "2007" };

/** A record with Boxes A and B (book sale); A holds Hatchet. */
function setUp() {
  const record = new InventoryRecord();
  record.setPurpose("sale");
  const { collection: a } = record.createCollection("Box 1", T(0));
  const { collection: b } = record.createCollection("Box 2", T(0));
  const { book } = record.addBook(a.id, { isbn: HATCHET, details: HATCHET_DETAILS, lookup: "found" }, T(1));
  return { record, a, b, hatchet: book };
}
const books = (record, c) => record.collection(c.id).books;

// ---- Collections --------------------------------------------------------------------

test("a Collection is created, renamed, given Notes and deleted; its word comes from the Purpose", () => {
  const record = new InventoryRecord();
  assert.equal(record.createCollection("  ", T(0)).reason, "Give the Collection a name first.");
  record.setPurpose("sale");
  assert.equal(record.createCollection("  ", T(0)).reason, "Give the Box a name first.");
  const { collection } = record.createCollection(" Box 1 ", T(0));
  assert.equal(collection.name, "Box 1");
  record.renameCollection(collection.id, "Box 1 (fiction)");
  record.setCollectionNotes(collection.id, " From the church drive ");
  assert.equal(record.collection(collection.id).name, "Box 1 (fiction)");
  assert.equal(record.collection(collection.id).notes, "From the church drive");
  assert.equal(record.renameCollection(collection.id, " ").reason, "A Box needs a name.");
  record.deleteCollection(collection.id);
  assert.deepEqual(record.collections(), []);
});

// ---- Scanning and Copies --------------------------------------------------------------

test("scanning a new ISBN saves nothing yet and says it's a new Book; the form then adds it", () => {
  const { record, a } = setUp();
  const scan = record.scanIsbn(a.id, ODYSSEY, T(2));
  assert.deepEqual(scan, { outcome: "new book", isbn: ODYSSEY, alsoIn: [] });
  assert.equal(books(record, a).length, 1);
  const { book } = record.addBook(a.id, { isbn: ODYSSEY }, T(2));
  assert.deepEqual({ ...book, id: undefined }, {
    id: undefined, isbn: ODYSSEY, lookup: "pending", copies: 1, firstScannedAt: T(2), values: {},
    details: { title: "", author: "", publisher: "", year: "" },
  });
});

test("scanning a Book already in this Collection adds a Copy; in another Collection it's noted", () => {
  const { record, a, b } = setUp();
  const again = record.scanIsbn(a.id, HATCHET, T(3));
  assert.equal(again.outcome, "copy added");
  assert.equal(again.book.copies, 2);
  assert.equal(record.scanIsbn(a.id, HATCHET, T(4)).book.copies, 3);
  assert.equal(books(record, a).length, 1, "still one Book");
  assert.deepEqual(record.scanIsbn(b.id, HATCHET, T(5)), { outcome: "new book", isbn: HATCHET, alsoIn: ["Box 1"] });
});

test("an ISBN-10 matches its ISBN-13; anything that isn't an ISBN is refused", () => {
  const { record, a } = setUp();
  assert.equal(record.scanIsbn(a.id, "1416936475", T(2)).outcome, "copy added"); // Hatchet's ISBN-10
  assert.deepEqual(record.scanIsbn(a.id, "0036000291452", T(2)), { outcome: "refused", reason: "That's not an ISBN." });
});

test("Copies can be set by hand (Undo uses this too), never below 1", () => {
  const { record, a, hatchet } = setUp();
  assert.equal(record.setCopies(a.id, hatchet.id, 12).outcome, "done");
  assert.equal(books(record, a)[0].copies, 12);
  for (const bad of [0, -1, 2.5]) assert.equal(record.setCopies(a.id, hatchet.id, bad).outcome, "refused");
  assert.equal(books(record, a)[0].copies, 12);
});

test("a Book without an ISBN needs a Title, and typed Books are never merged", () => {
  const { record, a } = setUp();
  assert.equal(record.addBook(a.id, {}, T(2)).reason, "A Book needs an ISBN or a Title.");
  record.addBook(a.id, { details: { title: "Old Hymnal" } }, T(2));
  record.addBook(a.id, { details: { title: "Old Hymnal" } }, T(3));
  const typed = books(record, a).filter(b => b.details.title === "Old Hymnal");
  assert.equal(typed.length, 2);
  assert.equal(typed[0].isbn, undefined);
  assert.equal(typed[0].lookup, undefined, "nothing to look up");
});

test("a typed ISBN that's wrong is refused, and one already here says to scan for a copy", () => {
  const { record, a } = setUp();
  assert.match(record.addBook(a.id, { isbn: "9781416936470" }, T(2)).reason, /^That's not an ISBN/);
  assert.equal(record.addBook(a.id, { isbn: HATCHET }, T(2)).reason, "That ISBN is already in this Box. Scan it again to add a copy.");
});

test("editing a Book changes its details and Fields but keeps its place, Copies and time", () => {
  const { record, a, hatchet } = setUp();
  record.addBook(a.id, { isbn: ODYSSEY }, T(2));
  record.setCopies(a.id, hatchet.id, 3);
  const result = record.editBook(a.id, hatchet.id, { isbn: HATCHET, details: { ...HATCHET_DETAILS, title: "Hatchet (20th anniversary)" } });
  assert.equal(result.outcome, "done");
  const [first] = books(record, a);
  assert.equal(first.details.title, "Hatchet (20th anniversary)");
  assert.equal(first.copies, 3);
  assert.equal(first.firstScannedAt, T(1));
  assert.equal(first.lookup, "found", "same ISBN: still looked up");
  assert.equal(record.editBook(a.id, hatchet.id, { isbn: ODYSSEY, details: HATCHET_DETAILS }).outcome, "refused");
});

test("giving a typed Book an ISBN later makes it wait for Lookup", () => {
  const { record, a } = setUp();
  const { book } = record.addBook(a.id, { details: { title: "The Odyssey" } }, T(2));
  record.editBook(a.id, book.id, { isbn: ODYSSEY, details: book.details });
  assert.equal(record.book(a.id, book.id).lookup, "pending");
  assert.deepEqual(record.booksAwaitingLookup(), [{ collectionId: a.id, bookId: book.id, isbn: ODYSSEY }]);
});

test("deleting a Book leaves the rest in scan order", () => {
  const { record, a, hatchet } = setUp();
  record.addBook(a.id, { isbn: ODYSSEY }, T(2));
  record.deleteBook(a.id, hatchet.id);
  assert.deepEqual(books(record, a).map(b => b.isbn), [ODYSSEY]);
});

// ---- Lookup -----------------------------------------------------------------------------

test("Lookup fills in only blank details, never what was typed, and marks the Book found", () => {
  const { record, a } = setUp();
  const { book } = record.addBook(a.id, { isbn: ODYSSEY, details: { title: "Odyssey (typed)" } }, T(2));
  record.applyLookup(a.id, book.id, ODYSSEY, { outcome: "found",
    details: { title: "The Odyssey", author: "Homer", publisher: "Penguin Classics", year: "2003" } });
  assert.deepEqual(record.book(a.id, book.id).details,
    { title: "Odyssey (typed)", author: "Homer", publisher: "Penguin Classics", year: "2003" });
  assert.equal(record.book(a.id, book.id).lookup, "found");
  assert.deepEqual(record.booksAwaitingLookup(), []);
});

test("not found is remembered; unreachable leaves the Book waiting; a changed ISBN ignores an old answer", () => {
  const { record, a } = setUp();
  const { book } = record.addBook(a.id, { isbn: ODYSSEY }, T(2));
  record.applyLookup(a.id, book.id, ODYSSEY, { outcome: "unreachable" });
  assert.equal(record.book(a.id, book.id).lookup, "pending");
  record.applyLookup(a.id, book.id, "9780000000002", { outcome: "found", details: { title: "Wrong" } });
  assert.equal(record.book(a.id, book.id).details.title, "");
  record.applyLookup(a.id, book.id, ODYSSEY, { outcome: "not found" });
  assert.equal(record.book(a.id, book.id).lookup, "not found");
  assert.equal(record.applyLookup(a.id, "gone", ODYSSEY, { outcome: "not found" }).outcome, "done");
});

// ---- Purpose ------------------------------------------------------------------------------

test("choosing a Purpose adds its starter Fields; changing it adds missing ones and removes nothing", () => {
  const record = new InventoryRecord();
  assert.equal(record.purpose(), undefined);
  assert.deepEqual(record.collectionWord(), { one: "Collection", many: "Collections" });
  assert.deepEqual(record.setPurpose("sale"), { outcome: "done", addedFields: 3 });
  assert.deepEqual(record.fields().map(f => f.name), ["Condition", "Price", "Category"]);
  assert.deepEqual(record.collectionWord(), { one: "Box", many: "Boxes" });
  record.setPurpose("personal");
  assert.deepEqual(record.fields().map(f => f.name), ["Condition", "Price", "Category", "Location", "Read?"]);
  assert.deepEqual(record.collectionWord(), { one: "Shelf", many: "Shelves" });
  assert.equal(record.setPurpose("nope").outcome, "refused");
  assert.equal(record.purpose(), "personal");
});

test("Settings carry the Purpose, and loading them chooses it", () => {
  const { record } = setUp();
  assert.equal(record.settings().purpose, "sale");
  const other = new InventoryRecord();
  const result = other.mergeSettings(record.settings());
  assert.equal(other.purpose(), "sale");
  assert.deepEqual(result.added, { fields: 3, values: 0 });
  assert.equal(new InventoryRecord().mergeSettings({ purpose: "zoo", fields: [] }).outcome, "refused");
});

// ---- Export status --------------------------------------------------------------------------

test("export status: not exported, exported, then changed by Books, Copies, Notes, names or Lookup", () => {
  const changes = {
    "a new Book": (r, a) => r.addBook(a.id, { isbn: ODYSSEY }, T(5)),
    "a Copy scanned": (r, a) => r.scanIsbn(a.id, HATCHET, T(5)),
    "Copies set": (r, a, h) => r.setCopies(a.id, h.id, 4),
    "details edited": (r, a, h) => r.editBook(a.id, h.id, { isbn: HATCHET, details: { ...HATCHET_DETAILS, year: "2000" } }),
    "a Book deleted": (r, a, h) => r.deleteBook(a.id, h.id),
    "renamed": (r, a) => r.renameCollection(a.id, "Box 9"),
    "Notes": (r, a) => r.setCollectionNotes(a.id, "Fiction"),
    "a Field added": r => r.addField("Shelf mark"),
  };
  for (const [what, change] of Object.entries(changes)) {
    const { record, a, b, hatchet } = setUp();
    assert.equal(record.collectionsNeedingExport(), 2);
    record.markExported([a.id, b.id], T(4));
    assert.deepEqual(record.exportStatus(a.id), { status: "exported", exportedAt: T(4) });
    assert.equal(record.collectionsNeedingExport(), 0);
    change(record, a, hatchet);
    assert.equal(record.exportStatus(a.id).status, "changed since export", what);
  }
});

test("Lookup filling in details counts as a change; saving an unchanged Book doesn't", () => {
  const { record, a, hatchet } = setUp();
  const { book } = record.addBook(a.id, { isbn: ODYSSEY }, T(2));
  record.markExported([a.id], T(4));
  record.editBook(a.id, hatchet.id, { isbn: HATCHET, details: HATCHET_DETAILS });
  assert.equal(record.exportStatus(a.id).status, "exported");
  record.applyLookup(a.id, book.id, ODYSSEY, { outcome: "found", details: { title: "The Odyssey" } });
  assert.equal(record.exportStatus(a.id).status, "changed since export");
});

test("the whole record survives a round trip through its JSON document", () => {
  const { record, a } = setUp();
  record.markExported([a.id], T(4));
  const back = InventoryRecord.fromJSON(JSON.parse(JSON.stringify(record.toJSON())));
  assert.deepEqual(back.toJSON(), record.toJSON());
  assert.equal(back.purpose(), "sale");
});

test("reading what you were given can't change the record", () => {
  const { record, a } = setUp();
  record.collections()[0].name = "changed";
  record.collection(a.id).books[0].copies = 99;
  assert.equal(record.collection(a.id).name, "Box 1");
  assert.equal(record.collection(a.id).books[0].copies, 1);
});
