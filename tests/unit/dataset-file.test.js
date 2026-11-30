// The dataset file: everything, saved compactly, then added to or used to replace another record.
import { test } from "node:test";
import assert from "node:assert/strict";
import { InventoryRecord, REFUSED, DONE } from "../../src/inventory-record.js";
import { datasetFileText, readDatasetFile, datasetFileName } from "../../src/dataset-file.js";

const HATCHET = "9781416936473";
const ODYSSEY = "9780140449136";
const NOW = "2026-12-01T17:00:00.000Z";

/** A classroom: Shelf A with 3 copies of Hatchet (one lent to Sam, one returned by Ana) and an Odyssey. */
function sample() {
  const record = new InventoryRecord();
  record.setPurpose("classroom");
  const condition = record.fields().find(f => f.name === "Condition");
  const { collection: shelf } = record.createCollection("Shelf A", NOW);
  const { book: hatchet } = record.addBook(shelf.id, { isbn: HATCHET, details: { title: "Hatchet" }, values: { [condition.id]: "Good" } }, NOW);
  record.setCopies(shelf.id, hatchet.id, 3);
  record.addBook(shelf.id, { isbn: ODYSSEY, details: { title: "The Odyssey" } }, NOW);
  const { borrower: sam } = record.addBorrower({ name: "Sam", phone: "555 0100" });
  const { borrower: ana } = record.addBorrower({ name: "Ana" });
  record.lendBook(shelf.id, hatchet.id, sam.id, NOW);
  const { loan } = record.lendBook(shelf.id, hatchet.id, ana.id, NOW);
  record.returnLoan(loan.id, NOW);
  return record;
}

const roundTrip = record => readDatasetFile(datasetFileText(record, new Date(NOW)));

test("a dataset file is compact JSON holding everything, marked as a shelfit dataset", () => {
  const text = datasetFileText(sample(), new Date(NOW));
  assert.ok(!text.includes("\n"));
  const doc = JSON.parse(text);
  assert.equal(doc.app, "shelfit");
  assert.equal(doc.kind, "dataset");
  assert.equal(doc.purpose, "classroom");
  assert.equal(doc.loans.length, 2);
  assert.equal(datasetFileName(new Date(2026, 11, 1)), "shelfit-dataset-2026-12-01.json");
});

test("replacing with a dataset gives an exact copy: Purpose, Borrowers and Loans included", () => {
  const original = sample();
  const { data } = roundTrip(original);
  assert.deepEqual(InventoryRecord.checkDataset(data), { outcome: DONE, collections: 1, books: 2, copies: 4, loans: 2 });
  assert.deepEqual(InventoryRecord.fromJSON(data).toJSON(), original.toJSON());
});

test("adding a dataset keeps everything here, matches Borrowers by name, and points the Loans at the added Books", () => {
  const mine = new InventoryRecord();
  mine.setPurpose("personal");
  mine.createCollection("Shelf A", NOW);
  const { borrower: myAna } = mine.addBorrower({ name: "ana" });
  const result = mine.addDataset(roundTrip(sample()).data);
  assert.equal(result.outcome, DONE);
  assert.equal(result.collections, 1);
  assert.equal(result.loans, 2);

  assert.equal(mine.purpose(), "personal", "this device's Purpose stays");
  const [, imported] = mine.collections();
  assert.equal(imported.name, "Shelf A (imported)");
  const hatchet = imported.books.find(b => b.isbn === HATCHET);
  assert.equal(hatchet.copies, 3);
  const condition = mine.fields().find(f => f.name === "Condition");
  assert.equal(hatchet.values[condition.id], "Good");
  assert.deepEqual(mine.borrowers().map(b => b.name).sort(), ["Sam", "ana"]);
  // Sam's copy is still out, on the added Book; Ana's returned Loan is hers here.
  assert.equal(mine.onLoan(imported.id, hatchet.id), 1);
  const loans = mine.allLoans(NOW);
  assert.equal(loans.find(l => l.borrowerName === "Ana").borrowerId, myAna.id);
  assert.ok(loans.every(l => l.collectionId === imported.id && l.bookId === hatchet.id));
  assert.equal(mine.loansOn(), true, "Loans out keep Loans on");
  assert.equal(mine.exportStatus(imported.id).status, "not exported");
});

test("a file that isn't a shelfit dataset is turned away, and nothing changes", () => {
  assert.equal(readDatasetFile("{"), null);
  assert.equal(readDatasetFile(JSON.stringify({ app: "scanit", kind: "dataset", kits: [], fields: [] })), null);
  const mine = sample();
  for (const broken of [{}, { collections: [], fields: [], purpose: "nonsense" },
    { collections: [{ id: "c", name: "Box", createdAt: NOW, books: [{ id: "b", details: {}, copies: 1, firstScannedAt: NOW }] }], fields: [] },
    { collections: [], fields: [], loans: [{ id: "l" }] }]) {
    assert.equal(InventoryRecord.checkDataset(broken).outcome, REFUSED);
    const before = mine.toJSON();
    assert.equal(mine.addDataset(broken).outcome, REFUSED);
    assert.deepEqual(mine.toJSON(), before);
  }
});
