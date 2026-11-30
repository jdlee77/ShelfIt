// Lending Copies to Borrowers: the Inventory record's rules for Loans.
import { test } from "node:test";
import assert from "node:assert/strict";
import { InventoryRecord } from "../../src/inventory-record.js";

const HATCHET = "9781416936473";
const ODYSSEY = "9780140449136";
const DAY = 86400000;
const at = days => new Date(Date.UTC(2026, 11, 1, 17) + days * DAY).toISOString(); // days after 1 Dec 2026

/** A classroom: Shelf A with 3 copies of Hatchet and 1 Odyssey; Borrowers Sam and Ana. */
function setUp() {
  const record = new InventoryRecord();
  record.setPurpose("classroom");
  const { collection: shelf } = record.createCollection("Shelf A", at(0));
  const { book: hatchet } = record.addBook(shelf.id, { isbn: HATCHET, details: { title: "Hatchet" } }, at(0));
  record.setCopies(shelf.id, hatchet.id, 3);
  const { book: odyssey } = record.addBook(shelf.id, { isbn: ODYSSEY, details: { title: "The Odyssey" } }, at(0));
  const { borrower: sam } = record.addBorrower({ name: "Sam", phone: "555 0100", note: "Room 12" });
  const { borrower: ana } = record.addBorrower({ name: "Ana" });
  return { record, shelf, hatchet, odyssey, sam, ana };
}

// ---- Loans on or off ----------------------------------------------------------------

test("Loans are on for library and classroom Purposes, off for the others, and switchable", () => {
  const record = new InventoryRecord();
  for (const [purpose, on] of [["personal", true], ["reference", true], ["classroom", true], ["sale", false], ["shop", false], ["other", false]]) {
    record.setPurpose(purpose);
    assert.equal(record.loansOn(), on, purpose);
  }
  record.setLoansOn(true);
  assert.equal(record.loansOn(), true, "the Settings switch wins over the Purpose");
  record.setPurpose("classroom");
  record.setLoansOn(false);
  assert.equal(record.loansOn(), false);
});

test("Loans can't be turned off while Copies are out, and stay on whatever the Purpose", () => {
  const { record, sam } = setUp();
  record.lend(sam.id, HATCHET, at(1));
  assert.match(record.setLoansOn(false).reason, /1 copy is on loan\. Loans stay on/);
  record.setPurpose("sale");
  assert.equal(record.loansOn(), true);
});

test("the default loan period is 14 days and can be changed to a whole number of days", () => {
  const record = new InventoryRecord();
  assert.equal(record.loanDays(), 14);
  assert.equal(record.setLoanDays(21).outcome, "done");
  for (const bad of [0, 400, 2.5, "7"]) assert.equal(record.setLoanDays(bad).outcome, "refused");
  assert.equal(record.loanDays(), 21);
});

// ---- Borrowers -----------------------------------------------------------------------

test("Borrowers need a name, can't share one, and are listed alphabetically with what they have out", () => {
  const { record, sam } = setUp();
  assert.equal(record.addBorrower({ name: " " }).reason, "Give the Borrower a name first.");
  assert.match(record.addBorrower({ name: "sam" }).reason, /There's already a Borrower called sam/);
  record.lend(sam.id, HATCHET, at(1));
  assert.deepEqual(record.borrowers().map(b => [b.name, b.out]), [["Ana", 0], ["Sam", 1]]);
  assert.deepEqual(record.borrower(sam.id), { id: sam.id, name: "Sam", phone: "555 0100", email: "", note: "Room 12" });
});

test("renaming a Borrower renames their Loans; deleting is refused while they have Copies out", () => {
  const { record, sam } = setUp();
  const { loan } = record.lend(sam.id, HATCHET, at(1));
  record.editBorrower(sam.id, { name: "Sam K.", phone: "555 0100" });
  assert.equal(record.currentLoans(at(1))[0].borrowerName, "Sam K.");
  assert.equal(record.deleteBorrower(sam.id).reason, "Sam K. has 1 copy out. Return it first.");
  record.returnLoan(loan.id, at(5));
  assert.equal(record.deleteBorrower(sam.id).outcome, "done");
  assert.equal(record.bookLoans(loan.collectionId, loan.bookId, at(6))[0].borrowerName, "Sam K.", "history keeps the name");
});

// ---- Lending -------------------------------------------------------------------------

test("lending a Copy by ISBN: due after the loan period; the Copies count doesn't change", () => {
  const { record, shelf, hatchet, sam } = setUp();
  const result = record.lend(sam.id, HATCHET, at(1));
  assert.equal(result.outcome, "lent");
  assert.equal(result.loan.title, "Hatchet");
  assert.equal(result.loan.borrowerName, "Sam");
  assert.equal(result.loan.dueAt, at(15));
  assert.equal(record.book(shelf.id, hatchet.id).copies, 3);
  assert.equal(record.onLoan(shelf.id, hatchet.id), 1);
});

test("when every copy is out, lending another is refused", () => {
  const { record, sam, ana } = setUp();
  record.lend(sam.id, HATCHET, at(1));
  record.lend(ana.id, HATCHET, at(1));
  record.lend(ana.id, HATCHET, at(1));
  assert.equal(record.lend(sam.id, HATCHET, at(2)).reason, "All 3 copies of Hatchet are on loan.");
  record.lend(sam.id, ODYSSEY, at(2));
  assert.equal(record.lend(ana.id, ODYSSEY, at(2)).reason, "The only copy of The Odyssey is on loan.");
});

test("a book that isn't in the inventory, or a code that isn't an ISBN, is reported", () => {
  const { record, sam } = setUp();
  assert.deepEqual(record.lend(sam.id, "9780439023528", at(1)), { outcome: "not in inventory", isbn: "9780439023528" });
  assert.equal(record.lend(sam.id, "4006381333931", at(1)).reason, "That's not an ISBN.");
});

test("the same ISBN in two Collections: lent from the one with a copy in, asked only when both have one", () => {
  const { record, shelf, sam, ana } = setUp();
  const { collection: other } = record.createCollection("Shelf B", at(0));
  const { book: second } = record.addBook(other.id, { isbn: ODYSSEY, details: { title: "The Odyssey" } }, at(0));
  const choose = record.lend(sam.id, ODYSSEY, at(1));
  assert.equal(choose.outcome, "choose collection");
  assert.deepEqual(choose.options.map(o => o.name), ["Shelf A", "Shelf B"]);
  record.lendBook(other.id, second.id, sam.id, at(1));
  const next = record.lend(ana.id, ODYSSEY, at(2));
  assert.equal(next.outcome, "lent");
  assert.equal(next.loan.collectionId, shelf.id, "the only one left with a copy in");
});

test("Undo removes a Loan as if it never happened", () => {
  const { record, shelf, hatchet, sam } = setUp();
  const { loan } = record.lend(sam.id, HATCHET, at(1));
  record.undoLend(loan.id);
  assert.equal(record.onLoan(shelf.id, hatchet.id), 0);
  assert.deepEqual(record.bookLoans(shelf.id, hatchet.id, at(1)), []);
});

// ---- Returning -----------------------------------------------------------------------

test("returning by ISBN: one Borrower has it, so it's returned; several, so the caller asks whose", () => {
  const { record, sam, ana } = setUp();
  record.lend(sam.id, ODYSSEY, at(1));
  const back = record.returnIsbn(ODYSSEY, at(3));
  assert.equal(back.outcome, "returned");
  assert.equal(back.loan.returnedAt, at(3));
  record.lend(sam.id, HATCHET, at(1));
  record.lend(ana.id, HATCHET, at(2));
  const choose = record.returnIsbn(HATCHET, at(4));
  assert.equal(choose.outcome, "choose loan");
  assert.deepEqual(choose.loans.map(l => l.borrowerName).sort(), ["Ana", "Sam"]);
  assert.equal(record.returnLoan(choose.loans[0].id, at(4)).outcome, "returned");
  assert.equal(record.returnIsbn(ODYSSEY, at(5)).reason, "No copy of that book is on loan.");
});

test("Undo puts a returned Copy back on Loan", () => {
  const { record, sam } = setUp();
  const { loan } = record.lend(sam.id, HATCHET, at(1));
  record.returnLoan(loan.id, at(2));
  record.undoReturn(loan.id);
  assert.equal(record.loanCounts(at(3)).out, 1);
});

// ---- Due dates and overdue -------------------------------------------------------------

test("Loans past their Due date are overdue, listed first, and counted", () => {
  const { record, sam, ana } = setUp();
  record.setLoanDays(7);
  record.lend(ana.id, HATCHET, at(10)); // due day 17
  const { loan: early } = record.lend(sam.id, ODYSSEY, at(1)); // due day 8
  assert.deepEqual(record.loanCounts(at(9)), { out: 2, overdue: 1 });
  const loans = record.currentLoans(at(9));
  assert.deepEqual(loans.map(l => [l.title, l.overdue]), [["The Odyssey", true], ["Hatchet", false]]);
  assert.equal(record.setDueDate(early.id, at(20)).outcome, "done");
  assert.deepEqual(record.loanCounts(at(9)), { out: 2, overdue: 0 });
  assert.equal(record.setDueDate(early.id, at(0)).reason, "A Loan can't be due before it was lent.");
});

// ---- Protection and history --------------------------------------------------------------

test("Copies on Loan protect their Book and Collection, and the count can't drop below them", () => {
  const { record, shelf, hatchet, sam, ana } = setUp();
  record.lend(sam.id, HATCHET, at(1));
  record.lend(ana.id, HATCHET, at(1));
  assert.equal(record.setCopies(shelf.id, hatchet.id, 1).reason, "2 copies are on loan, so there can't be fewer than 2.");
  assert.equal(record.deleteBook(shelf.id, hatchet.id).reason, "2 copies are on loan (to Sam and Ana). Return them first.");
  assert.equal(record.deleteCollection(shelf.id).reason, "2 copies from Shelf A are on loan (to Sam and Ana). Return them first.");
  assert.equal(record.setCopies(shelf.id, hatchet.id, 2).outcome, "done");
});

test("a Book's and a Borrower's Loan history, newest first, survives the Book being deleted", () => {
  const { record, shelf, odyssey, sam, ana } = setUp();
  const { loan: first } = record.lend(sam.id, ODYSSEY, at(1));
  record.returnLoan(first.id, at(3));
  record.lend(ana.id, ODYSSEY, at(4));
  assert.deepEqual(record.bookLoans(shelf.id, odyssey.id, at(5)).map(l => l.borrowerName), ["Ana", "Sam"]);
  record.returnIsbn(ODYSSEY, at(6));
  record.deleteBook(shelf.id, odyssey.id);
  const history = record.borrowerLoans(sam.id, at(7));
  assert.equal(history.length, 1);
  assert.equal(history[0].title, "The Odyssey", "the title is remembered");
});

test("lending and returning mark the Collection as changed since export", () => {
  const { record, shelf, sam } = setUp();
  record.markExported([shelf.id], at(1));
  const { loan } = record.lend(sam.id, HATCHET, at(2));
  assert.equal(record.exportStatus(shelf.id).status, "changed since export");
  record.markExported([shelf.id], at(3));
  record.returnLoan(loan.id, at(4));
  assert.equal(record.exportStatus(shelf.id).status, "changed since export");
});

test("Settings carry Loans on or off and the loan period; Borrowers and Loans never", () => {
  const { record, sam } = setUp();
  record.lend(sam.id, HATCHET, at(1));
  record.setLoanDays(21);
  const settings = record.settings();
  assert.equal(settings.loanDays, 21);
  assert.doesNotMatch(JSON.stringify(settings), /Sam|borrower|loans"?:\s*\[/i);
  const other = new InventoryRecord();
  other.mergeSettings({ ...settings, loans: true });
  assert.equal(other.loanDays(), 21);
  assert.equal(other.loansOn(), true);
});

test("Borrowers and Loans survive the round trip through the JSON document", () => {
  const { record, sam } = setUp();
  record.lend(sam.id, HATCHET, at(1));
  const back = InventoryRecord.fromJSON(JSON.parse(JSON.stringify(record.toJSON())));
  assert.deepEqual(back.toJSON(), record.toJSON());
  assert.equal(back.loanCounts(at(2)).out, 1);
});
