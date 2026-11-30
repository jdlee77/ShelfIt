// Inventory record: every rule about Collections, Books, Copies, Lookup results, the Purpose,
// Fields, Pick lists, Borrowers and Loans lives here. Pure: no page, camera, network or storage access. The caller
// passes in the time ("now"), and the whole record turns into one plain JSON document for the Store.
import { toIsbn13 } from "./isbn.js";
import { PURPOSES, purposeById } from "./purposes.js";

const newId = () => globalThis.crypto.randomUUID();
const copy = value => structuredClone(value);
const cleanText = value => String(value ?? "").trim();
const sameText = (a, b) => a.toLocaleLowerCase() === b.toLocaleLowerCase();
const alphabetical = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
const DETAILS = ["title", "author", "publisher", "year"];
const noDetails = () => ({ title: "", author: "", publisher: "", year: "" });

// Outcomes: operations return one of these rather than throwing.
export const ADDED = "added";
export const DONE = "done";
export const REFUSED = "refused";
export const COPY_ADDED = "copy added"; // scanned a Book already in this Collection: one more Copy
export const NEW_BOOK = "new book"; // scanned an ISBN not yet in this Collection: nothing saved yet
export const LENT = "lent";
export const RETURNED = "returned";
export const NOT_IN_INVENTORY = "not in inventory"; // lending an ISBN no Collection holds
export const CHOOSE_COLLECTION = "choose collection"; // lending an ISBN with copies in more than one Collection
export const CHOOSE_LOAN = "choose loan"; // returning an ISBN that more than one Borrower has out

export const DEFAULT_LOAN_DAYS = 14;
const DAY_MS = 86400000;

// Where a Book stands with Lookup. Typed Books without an ISBN have none.
export const LOOKUP_PENDING = "pending"; // not looked up yet (no signal at the time)
export const LOOKUP_FOUND = "found";
export const LOOKUP_NOT_FOUND = "not found";

// Export status of a Collection: see exportStatus().
export const NOT_EXPORTED = "not exported";
export const EXPORTED = "exported";
export const CHANGED_SINCE_EXPORT = "changed since export";

const refused = reason => ({ outcome: REFUSED, reason });
const done = extra => ({ outcome: DONE, ...extra });

const validLoanDays = days => Number.isInteger(days) && days >= 1 && days <= 365;
const cleanBorrower = ({ name, phone, email, note } = {}) =>
  ({ name: cleanText(name), phone: cleanText(phone), email: cleanText(email), note: cleanText(note) });
const plural = (n, word) => `${n} ${n === 1 ? word : /[^aeiou]y$/.test(word) ? `${word.slice(0, -1)}ies` : `${word}s`}`;
const listOf = names => new Intl.ListFormat("en", { type: "conjunction" }).format(names);
const bookName = book => book.details.title || `ISBN ${book.isbn}`;

// ---- Checking a dataset's shape (it may come from a file) ---------------------------
const isText = v => typeof v === "string";
const isOptional = (v, check) => v === undefined || v === null || check(v);
const isTextMap = v => v !== null && typeof v === "object" && !Array.isArray(v) && Object.values(v).every(isText);
const isDetails = d => isTextMap(d) && DETAILS.every(key => isOptional(d[key], isText));
const isBook = b => b && isText(b.id) && isOptional(b.isbn, isText) && isOptional(b.lookup, isText) && isDetails(b.details)
  && Number.isInteger(b.copies) && b.copies >= 1 && isText(b.firstScannedAt) && isOptional(b.values, isTextMap)
  && (cleanText(b.isbn) || cleanText(b.details.title));
const isCollection = c => c && isText(c.id) && isText(c.name) && cleanText(c.name) && isText(c.createdAt)
  && isOptional(c.notes, isText) && Array.isArray(c.books) && c.books.every(isBook);
const isField = f => f && isText(f.id) && isText(f.name) && Array.isArray(f.picks) && f.picks.every(isText);
const isBorrower = b => b && isText(b.id) && isText(b.name) && cleanText(b.name)
  && ["phone", "email", "note"].every(key => isOptional(b[key], isText));
const isLoan = l => l && ["id", "collectionId", "bookId", "borrowerId", "borrowerName", "lentAt", "dueAt"].every(key => isText(l[key]))
  && ["title", "isbn", "returnedAt"].every(key => isOptional(l[key], isText));
/** Whether doc is a whole record, as toJSON gives it. */
const isDataset = doc => doc && Array.isArray(doc.collections) && doc.collections.every(isCollection)
  && Array.isArray(doc.fields) && doc.fields.every(isField)
  && isOptional(doc.borrowers, v => Array.isArray(v) && v.every(isBorrower))
  && isOptional(doc.loans, v => Array.isArray(v) && v.every(isLoan))
  && isOptional(doc.purpose, id => PURPOSES.some(p => p.id === id))
  && isOptional(doc.loansSetting, v => typeof v === "boolean") && isOptional(doc.loanDays, validLoanDays);

export class InventoryRecord {
  #collections;
  #fields; // [{ id, name, picks: [value] }], in Settings order
  #purpose; // a Purpose id, or undefined until one is chosen
  #borrowers; // [{ id, name, phone, email, note }]
  #loans; // [{ id, collectionId, bookId, borrowerId, borrowerName, title, isbn, lentAt, dueAt, returnedAt }]
  #loansSetting; // true or false once chosen in Settings; undefined follows the Purpose
  #loanDays; // the default loan period

  constructor(doc) {
    this.#collections = copy(doc?.collections ?? []);
    this.#fields = copy(doc?.fields ?? []);
    this.#purpose = doc?.purpose;
    this.#borrowers = copy(doc?.borrowers ?? []);
    this.#loans = copy(doc?.loans ?? []);
    this.#loansSetting = doc?.loansSetting;
    this.#loanDays = doc?.loanDays ?? DEFAULT_LOAN_DAYS;
  }

  static fromJSON(doc) {
    return new InventoryRecord(doc);
  }

  toJSON() {
    return {
      purpose: this.#purpose, collections: copy(this.#collections), fields: copy(this.#fields),
      borrowers: copy(this.#borrowers), loans: copy(this.#loans), loansSetting: this.#loansSetting, loanDays: this.#loanDays,
    };
  }

  // ---- Purpose -------------------------------------------------------------------

  /** The chosen Purpose's id, or undefined if none has been chosen yet. */
  purpose() {
    return this.#purpose;
  }

  /** What a Collection is called under the current Purpose: { one: "Box", many: "Boxes" }. */
  collectionWord() {
    const { one, many } = purposeById(this.#purpose);
    return { one, many };
  }

  /**
   * Choose a Purpose: its starter Fields that are missing are added; nothing is removed.
   * { outcome: "done", addedFields } or { outcome: "refused", reason }.
   */
  setPurpose(id) {
    if (!PURPOSES.some(p => p.id === id)) return refused("That isn't one of shelfit's Purposes.");
    this.#purpose = id;
    let addedFields = 0;
    for (const name of purposeById(id).fields) {
      if (this.#fields.some(f => sameText(f.name, name))) continue;
      this.#fields.push({ id: newId(), name, picks: [] });
      addedFields++;
    }
    if (addedFields) this.#markAllChanged();
    return done({ addedFields });
  }

  // ---- Collections ---------------------------------------------------------------

  /** All Collections, in the order they were created. */
  collections() {
    return copy(this.#collections);
  }

  /** One Collection, or undefined. */
  collection(id) {
    const collection = this.#findCollection(id);
    return collection && copy(collection);
  }

  /** One Book in a Collection, or undefined. */
  book(collectionId, bookId) {
    const book = this.#findCollection(collectionId)?.books.find(b => b.id === bookId);
    return book && copy(book);
  }

  /** Create a Collection: { outcome: "added", collection } or { outcome: "refused", reason }. */
  createCollection(name, now) {
    const clean = cleanText(name);
    if (!clean) return refused(`Give the ${this.collectionWord().one} a name first.`);
    const collection = { id: newId(), name: clean, createdAt: now, books: [] };
    this.#collections.push(collection);
    return { outcome: ADDED, collection: copy(collection) };
  }

  renameCollection(collectionId, name) {
    const collection = this.#collectionOrThrow(collectionId);
    const clean = cleanText(name);
    if (!clean) return refused(`A ${this.collectionWord().one} needs a name.`);
    if (clean !== collection.name) this.#markChanged(collection);
    collection.name = clean;
    return done();
  }

  /** Set a Collection's Notes (any number of lines). Blank Notes are removed. */
  setCollectionNotes(collectionId, notes) {
    const collection = this.#collectionOrThrow(collectionId);
    const clean = cleanText(notes);
    if (clean !== (collection.notes ?? "")) this.#markChanged(collection);
    if (clean) collection.notes = clean;
    else delete collection.notes;
    return done();
  }

  /** Delete a Collection and every Book in it; refused while any of its Copies are on Loan. */
  deleteCollection(collectionId) {
    const collection = this.#collectionOrThrow(collectionId);
    const out = this.#outLoans().filter(l => l.collectionId === collectionId);
    if (out.length) {
      return refused(`${plural(out.length, "copy")} from ${collection.name} ${out.length === 1 ? "is" : "are"} on loan `
        + `(to ${listOf([...new Set(out.map(l => l.borrowerName))])}). Return them first.`);
    }
    this.#collections = this.#collections.filter(c => c.id !== collectionId);
    return done();
  }

  // ---- Books ---------------------------------------------------------------------

  /**
   * A scanned (or typed) ISBN for this Collection. If the Book is already here, one Copy is added:
   * { outcome: "copy added", book, alsoIn }. Otherwise nothing is saved yet and the caller shows the
   * Book form: { outcome: "new book", isbn, alsoIn }. alsoIn: names of other Collections with it.
   * Not an ISBN: { outcome: "refused", reason }.
   */
  scanIsbn(collectionId, text, now) {
    const collection = this.#collectionOrThrow(collectionId);
    const isbn = toIsbn13(text);
    if (!isbn) return refused("That's not an ISBN.");
    const alsoIn = this.#otherCollectionsWith(collection, isbn);
    const book = collection.books.find(b => b.isbn === isbn);
    if (!book) return { outcome: NEW_BOOK, isbn, alsoIn };
    book.copies += 1;
    this.#markChanged(collection);
    return { outcome: COPY_ADDED, book: copy(book), alsoIn };
  }

  /**
   * Add a Book: { outcome: "added", book } or { outcome: "refused", reason }.
   * isbn: as scanned or typed (optional); details: { title, author, publisher, year }; a Book needs
   * an ISBN or a Title. lookup: where it stands with Lookup (for a Book with an ISBN; "pending" if
   * left out). values: { [fieldId]: text }. Each new value joins its Field's Pick list.
   */
  addBook(collectionId, { isbn: isbnText, details = {}, values = {}, lookup } = {}, now) {
    const collection = this.#collectionOrThrow(collectionId);
    const isbn = cleanText(isbnText) ? toIsbn13(isbnText) : undefined;
    const clean = this.#cleanDetails(details);
    const problem = this.#bookProblem(collection, isbnText, isbn, clean);
    if (problem) return refused(problem);
    const book = {
      id: newId(), ...(isbn && { isbn, lookup: lookup ?? LOOKUP_PENDING }), details: clean, copies: 1,
      firstScannedAt: now, values: this.#cleanValues(values),
    };
    this.#growPickLists(book.values);
    collection.books.push(book);
    this.#markChanged(collection);
    return { outcome: ADDED, book: copy(book) };
  }

  /**
   * Change a Book's ISBN, details and Field values. It keeps its place, Copies and first-scanned time.
   * A new ISBN means it hasn't been looked up yet. { outcome: "done", book } or "refused".
   */
  editBook(collectionId, bookId, { isbn: isbnText, details = {}, values = {} } = {}) {
    const collection = this.#collectionOrThrow(collectionId);
    const book = this.#bookOrThrow(collection, bookId);
    const isbn = cleanText(isbnText) ? toIsbn13(isbnText) : undefined;
    const clean = this.#cleanDetails(details);
    const problem = this.#bookProblem(collection, isbnText, isbn, clean, book);
    if (problem) return refused(problem);
    const newValues = this.#cleanValues(values);
    const before = JSON.stringify([book.isbn, book.details, this.#cleanValues(book.values ?? {})]);
    if (isbn !== book.isbn) {
      if (isbn) book.lookup = LOOKUP_PENDING;
      else delete book.lookup;
    }
    if (isbn) book.isbn = isbn;
    else delete book.isbn;
    book.details = clean;
    book.values = newValues;
    this.#growPickLists(newValues);
    if (JSON.stringify([book.isbn, book.details, newValues]) !== before) this.#markChanged(collection);
    return done({ book: copy(book) });
  }

  /** Set how many Copies of a Book were counted (at least 1; delete the Book to remove it). */
  setCopies(collectionId, bookId, copies) {
    const collection = this.#collectionOrThrow(collectionId);
    const book = this.#bookOrThrow(collection, bookId);
    if (!Number.isInteger(copies) || copies < 1) return refused("A Book has at least 1 copy. To remove it, delete it.");
    const onLoan = this.onLoan(collectionId, bookId);
    if (copies < onLoan) return refused(`${plural(onLoan, "copy")} ${onLoan === 1 ? "is" : "are"} on loan, so there can't be fewer than ${onLoan}.`);
    if (copies !== book.copies) this.#markChanged(collection);
    book.copies = copies;
    return done({ book: copy(book) });
  }

  /** Delete a Book; refused while any of its Copies are on Loan. Its returned Loans stay in the history. */
  deleteBook(collectionId, bookId) {
    const collection = this.#collectionOrThrow(collectionId);
    this.#bookOrThrow(collection, bookId);
    const out = this.#outLoans().filter(l => l.bookId === bookId);
    if (out.length) {
      return refused(`${plural(out.length, "copy")} ${out.length === 1 ? "is" : "are"} on loan `
        + `(to ${listOf([...new Set(out.map(l => l.borrowerName))])}). Return ${out.length === 1 ? "it" : "them"} first.`);
    }
    collection.books = collection.books.filter(b => b.id !== bookId);
    this.#markChanged(collection);
    return done();
  }

  /** Field values a new Book in this Collection starts with: the previous Book's. */
  startingValues(collectionId) {
    const last = this.#findCollection(collectionId)?.books.at(-1);
    return this.#cleanValues(last?.values ?? {});
  }

  // ---- Lookup --------------------------------------------------------------------

  /** Books waiting to be looked up, across all Collections: [{ collectionId, bookId, isbn }]. */
  booksAwaitingLookup() {
    return this.#collections.flatMap(c => c.books
      .filter(b => b.lookup === LOOKUP_PENDING)
      .map(b => ({ collectionId: c.id, bookId: b.id, isbn: b.isbn })));
  }

  /**
   * Record what Lookup found for a Book: { outcome: "found", details } fills in only the details
   * still blank (never overwriting what was typed); { outcome: "not found" } marks it so.
   * Anything else (unreachable) leaves it waiting. Ignored if the Book is gone or its ISBN changed.
   */
  applyLookup(collectionId, bookId, isbn, result) {
    const collection = this.#findCollection(collectionId);
    const book = collection?.books.find(b => b.id === bookId);
    if (!book || book.isbn !== isbn) return done({ changed: false });
    if (result?.outcome === LOOKUP_FOUND) {
      const found = this.#cleanDetails(result.details ?? {});
      let changed = false;
      for (const key of DETAILS) {
        if (!book.details[key] && found[key]) { book.details[key] = found[key]; changed = true; }
      }
      book.lookup = LOOKUP_FOUND;
      if (changed) this.#markChanged(collection);
      return done({ changed: true });
    }
    if (result?.outcome === LOOKUP_NOT_FOUND) {
      book.lookup = LOOKUP_NOT_FOUND;
      return done({ changed: true });
    }
    return done({ changed: false });
  }

  // ---- Export status ---------------------------------------------------------------

  /**
   * A Collection's Export status: { status, exportedAt }. status is "not exported" (never in an
   * Export), "exported" (unchanged since its last Export, at exportedAt) or "changed since export"
   * (its Books, Copies, Notes or name changed after that Export, or the Fields changed, which
   * changes every Collection sheet's columns).
   */
  exportStatus(collectionId) {
    const collection = this.#collectionOrThrow(collectionId);
    if (!collection.exportedAt) return { status: NOT_EXPORTED };
    return { status: collection.changedSinceExport ? CHANGED_SINCE_EXPORT : EXPORTED, exportedAt: collection.exportedAt };
  }

  /** How many Collections still need sending: not exported yet, or changed since their last Export. */
  collectionsNeedingExport() {
    return this.#collections.filter(c => this.exportStatus(c.id).status !== EXPORTED).length;
  }

  /** Mark these Collections as exported now: they were just included in an Export. */
  markExported(collectionIds, now) {
    for (const id of collectionIds) {
      const collection = this.#collectionOrThrow(id);
      collection.exportedAt = now;
      delete collection.changedSinceExport;
    }
    return done();
  }

  // ---- Fields and Pick lists -------------------------------------------------------

  /** The Fields in Settings order, each with its Pick list in alphabetical order. */
  fields() {
    return this.#fields.map(f => ({ ...copy(f), picks: [...f.picks].sort(alphabetical) }));
  }

  /** A Field's Pick list values to offer: those containing what's typed (any case), not one already chosen. */
  matchingPicks(fieldId, typed) {
    const text = cleanText(typed).toLocaleLowerCase();
    return this.fields().find(f => f.id === fieldId).picks
      .filter(p => p.toLocaleLowerCase().includes(text) && !sameText(p, text));
  }

  addField(name) {
    const clean = cleanText(name);
    const problem = this.#fieldNameProblem(clean);
    if (problem) return refused(problem);
    const field = { id: newId(), name: clean, picks: [] };
    this.#fields.push(field);
    this.#markAllChanged();
    return { outcome: ADDED, field: copy(field) };
  }

  renameField(fieldId, name) {
    const field = this.#findField(fieldId);
    const clean = cleanText(name);
    const problem = this.#fieldNameProblem(clean, field);
    if (problem) return refused(problem);
    if (clean !== field.name) this.#markAllChanged();
    field.name = clean;
    return done();
  }

  /** Move a Field to a new position in Settings order (0 is first). */
  moveField(fieldId, toIndex) {
    const field = this.#findField(fieldId);
    const from = this.#fields.indexOf(field);
    this.#fields.splice(from, 1);
    const to = Math.max(0, Math.min(toIndex, this.#fields.length));
    this.#fields.splice(to, 0, field);
    if (to !== from) this.#markAllChanged();
    return done();
  }

  /** Remove a Field. Its values go from every Book too, so they no longer appear in Exports. */
  removeField(fieldId) {
    this.#fields = this.#fields.filter(f => f.id !== fieldId);
    for (const collection of this.#collections) for (const book of collection.books) delete book.values?.[fieldId];
    this.#markAllChanged();
    return done();
  }

  /** Rename a Pick list value. Books already saved keep the old value. */
  renamePick(fieldId, value, newValue) {
    const field = this.#findField(fieldId);
    const clean = cleanText(newValue);
    if (!clean) return refused("A Pick list value can't be blank.");
    const others = field.picks.filter(p => p !== value);
    field.picks = others.some(p => sameText(p, clean)) ? others : [...others, clean];
    return done();
  }

  /** Remove a Pick list value. Books already saved keep it. */
  removePick(fieldId, value) {
    const field = this.#findField(fieldId);
    field.picks = field.picks.filter(p => p !== value);
    return done();
  }

  // ---- Settings --------------------------------------------------------------------

  /**
   * The Settings: the Purpose, the Fields with their Pick lists by name, whether Loans are on (if
   * chosen) and the default loan period. Never any Collections, Books, Borrowers or Loans.
   */
  settings() {
    return {
      purpose: this.#purpose, fields: this.fields().map(({ name, picks }) => ({ name, picks })),
      ...(this.#loansSetting !== undefined && { loans: this.#loansSetting }), loanDays: this.#loanDays,
    };
  }

  /**
   * Merge loaded Settings into these: the Purpose (if the file has one) is chosen; Fields are
   * matched by name; missing Fields and Pick list values are added; nothing is removed, and
   * Collections are never touched.
   * { outcome: "done", added: { fields, values } } or { outcome: "refused", reason }.
   */
  mergeSettings(settings) {
    const incoming = settings?.fields;
    const valid = Array.isArray(incoming) && incoming.every(f =>
      typeof f?.name === "string" && (f.picks === undefined || (Array.isArray(f.picks) && f.picks.every(p => typeof p === "string"))))
      && (settings.purpose === undefined || PURPOSES.some(p => p.id === settings.purpose))
      && (settings.loans === undefined || typeof settings.loans === "boolean")
      && (settings.loanDays === undefined || validLoanDays(settings.loanDays));
    if (!valid) return refused("That isn't a shelfit Settings file.");
    const added = { fields: 0, values: 0 };
    if (settings.purpose) added.fields += this.setPurpose(settings.purpose).addedFields;
    if (settings.loans !== undefined) this.setLoansOn(settings.loans); // refused (kept on) while Copies are out
    if (settings.loanDays !== undefined) this.#loanDays = settings.loanDays;
    for (const { name, picks = [] } of incoming) {
      const clean = cleanText(name);
      if (!clean) continue;
      let field = this.#fields.find(f => sameText(f.name, clean));
      if (!field) {
        field = { id: newId(), name: clean, picks: [] };
        this.#fields.push(field);
        this.#markAllChanged();
        added.fields++;
      }
      for (const value of picks) if (this.#addPick(field, value)) added.values++;
    }
    return done({ added });
  }

  // ---- Dataset -----------------------------------------------------------------------

  /**
   * Check a loaded dataset (everything, as toJSON gives it) before it's added or used to replace
   * this record. { outcome: "done", collections, books, copies, loans } (counts) or "refused".
   */
  static checkDataset(doc) {
    if (!isDataset(doc)) return refused("That isn't a shelfit dataset file, or it's damaged.");
    const books = doc.collections.flatMap(c => c.books);
    return done({ collections: doc.collections.length, books: books.length,
      copies: books.reduce((n, b) => n + b.copies, 0), loans: (doc.loans ?? []).length });
  }

  /**
   * Add a checked dataset to this record. Its Collections are added as new ones (a name already
   * used gets "(imported)" after it), with their Books and Notes but not their Export marks; its
   * Fields are matched by name, and missing Fields and Pick list values are added; its Borrowers are
   * matched by name, and missing ones added; its Loans (out and returned) come too, pointing at the
   * added Books and Borrowers. This record's Purpose and Loans settings stay; nothing is removed.
   * { outcome: "done", collections, books, copies, loans, fields } (counts added) or "refused".
   */
  addDataset(doc) {
    const check = InventoryRecord.checkDataset(doc);
    if (check.outcome === REFUSED) return check;
    // Their ids -> ours. An id the file mentions but doesn't hold (a Loan's deleted Book) gets a new one.
    const ids = { fields: {}, collections: {}, books: {}, borrowers: {} };
    const ours = (map, id) => (map[id] ??= newId());
    let fields = 0;
    for (const theirs of doc.fields) {
      const name = cleanText(theirs.name);
      if (!name) continue;
      let mine = this.#fields.find(f => sameText(f.name, name));
      if (!mine) {
        mine = { id: newId(), name, picks: [] };
        this.#fields.push(mine);
        this.#markAllChanged();
        fields++;
      }
      for (const value of theirs.picks) this.#addPick(mine, value);
      ids.fields[theirs.id] = mine.id;
    }
    for (const collection of doc.collections) {
      this.#collections.push({
        id: ours(ids.collections, collection.id), name: this.#importedName(cleanText(collection.name)), createdAt: collection.createdAt,
        ...(cleanText(collection.notes) && { notes: cleanText(collection.notes) }),
        books: collection.books.map(book => {
          const values = {};
          for (const [id, value] of Object.entries(book.values ?? {})) if (ids.fields[id] && cleanText(value)) values[ids.fields[id]] = cleanText(value);
          this.#growPickLists(values);
          return {
            id: ours(ids.books, book.id), ...(book.isbn && { isbn: book.isbn, lookup: book.lookup ?? LOOKUP_PENDING }),
            details: { ...noDetails(), ...Object.fromEntries(DETAILS.map(key => [key, cleanText(book.details[key])])) },
            copies: book.copies, firstScannedAt: book.firstScannedAt, values,
          };
        }),
      });
    }
    for (const borrower of doc.borrowers ?? []) {
      const mine = this.#borrowers.find(b => sameText(b.name, cleanText(borrower.name)));
      if (mine) { ids.borrowers[borrower.id] = mine.id; continue; }
      this.#borrowers.push({ id: ours(ids.borrowers, borrower.id), ...cleanBorrower(borrower) });
    }
    for (const loan of doc.loans ?? []) {
      this.#loans.push({
        ...copy(loan), id: newId(), collectionId: ours(ids.collections, loan.collectionId),
        bookId: ours(ids.books, loan.bookId), borrowerId: ours(ids.borrowers, loan.borrowerId),
      });
    }
    if (!this.#purpose && doc.purpose) this.#purpose = doc.purpose;
    return done({ ...check, fields, outcome: DONE });
  }

  /** A Collection name not already used: the name itself, else "name (imported)", "name (imported 2)"... */
  #importedName(name) {
    const used = n => this.#collections.some(c => sameText(c.name, n));
    if (!used(name)) return name;
    for (let i = 1; ; i++) {
      const candidate = `${name} (imported${i > 1 ? ` ${i}` : ""})`;
      if (!used(candidate)) return candidate;
    }
  }

  // ---- Loans -----------------------------------------------------------------------

  /** Whether Loans are on: as chosen in Settings, else as the Purpose says; always on while Copies are out. */
  loansOn() {
    if (this.#outLoans().length) return true;
    return this.#loansSetting ?? Boolean(purposeById(this.#purpose).loans);
  }

  /** Turn Loans on or off in Settings. Turning them off is refused while any Copies are on Loan. */
  setLoansOn(on) {
    const out = this.#outLoans().length;
    if (!on && out) return refused(`${plural(out, "copy")} ${out === 1 ? "is" : "are"} on loan. Loans stay on until they're returned.`);
    this.#loansSetting = Boolean(on);
    return done();
  }

  /** The default loan period, in days. */
  loanDays() {
    return this.#loanDays;
  }

  setLoanDays(days) {
    if (!validLoanDays(days)) return refused("The loan period is a whole number of days, from 1 to 365.");
    this.#loanDays = days;
    return done();
  }

  /** The Borrowers, alphabetically, each with how many Copies they have out. */
  borrowers() {
    return this.#borrowers.map(b => ({ ...copy(b), out: this.#outLoans().filter(l => l.borrowerId === b.id).length }))
      .sort((a, b) => alphabetical(a.name, b.name));
  }

  borrower(id) {
    const borrower = this.#borrowers.find(b => b.id === id);
    return borrower && copy(borrower);
  }

  /** Add a Borrower: { outcome: "added", borrower } or "refused" (no name, or the name is taken). */
  addBorrower(details) {
    const clean = cleanBorrower(details);
    const problem = this.#borrowerProblem(clean);
    if (problem) return refused(problem);
    const borrower = { id: newId(), ...clean };
    this.#borrowers.push(borrower);
    return { outcome: ADDED, borrower: copy(borrower) };
  }

  /** Change a Borrower's name, contact details or note. Their Loans show the new name. */
  editBorrower(id, details) {
    const borrower = this.#borrowerOrThrow(id);
    const clean = cleanBorrower(details);
    const problem = this.#borrowerProblem(clean, borrower);
    if (problem) return refused(problem);
    Object.assign(borrower, clean);
    for (const loan of this.#loans.filter(l => l.borrowerId === id)) {
      if (loan.borrowerName !== clean.name) { loan.borrowerName = clean.name; this.#markLoanChanged(loan); }
    }
    return done();
  }

  /** Delete a Borrower; refused while they have Copies out. Their past Loans keep their name. */
  deleteBorrower(id) {
    const borrower = this.#borrowerOrThrow(id);
    const out = this.#outLoans().filter(l => l.borrowerId === id).length;
    if (out) return refused(`${borrower.name} has ${plural(out, "copy")} out. Return ${out === 1 ? "it" : "them"} first.`);
    this.#borrowers = this.#borrowers.filter(b => b.id !== id);
    return done();
  }

  /**
   * Lend a Copy of the Book with this ISBN (as scanned or typed) to a Borrower. Outcomes:
   * - { outcome: "lent", loan }
   * - { outcome: "not in inventory", isbn }: no Collection holds it (the caller can offer to add it)
   * - { outcome: "choose collection", options: [{ collectionId, bookId, name }] }: copies are in in
   *   more than one Collection; lend with lendBook once one is chosen
   * - { outcome: "refused", reason }: not an ISBN, or every copy is already out
   */
  lend(borrowerId, text, now) {
    this.#borrowerOrThrow(borrowerId);
    const isbn = toIsbn13(text);
    if (!isbn) return refused("That's not an ISBN.");
    const holding = this.#collections.flatMap(c => c.books.filter(b => b.isbn === isbn).map(book => ({ collection: c, book })));
    if (!holding.length) return { outcome: NOT_IN_INVENTORY, isbn };
    const withCopyIn = holding.filter(({ collection, book }) => this.onLoan(collection.id, book.id) < book.copies);
    if (!withCopyIn.length) {
      const copies = holding.reduce((total, { book }) => total + book.copies, 0);
      const title = holding[0].book.details.title || `ISBN ${isbn}`;
      return refused(copies === 1 ? `The only copy of ${title} is on loan.` : `All ${copies} copies of ${title} are on loan.`);
    }
    if (withCopyIn.length > 1) {
      return { outcome: CHOOSE_COLLECTION,
        options: withCopyIn.map(({ collection, book }) => ({ collectionId: collection.id, bookId: book.id, name: collection.name })) };
    }
    return this.lendBook(withCopyIn[0].collection.id, withCopyIn[0].book.id, borrowerId, now);
  }

  /** Lend a Copy of this Book to a Borrower, due back after the default loan period. */
  lendBook(collectionId, bookId, borrowerId, now) {
    const collection = this.#collectionOrThrow(collectionId);
    const book = this.#bookOrThrow(collection, bookId);
    const borrower = this.#borrowerOrThrow(borrowerId);
    if (this.onLoan(collectionId, bookId) >= book.copies) {
      return refused(book.copies === 1 ? `The only copy of ${bookName(book)} is on loan.` : `All ${book.copies} copies of ${bookName(book)} are on loan.`);
    }
    const loan = {
      id: newId(), collectionId, bookId, borrowerId, borrowerName: borrower.name,
      title: book.details.title, isbn: book.isbn, lentAt: now,
      dueAt: new Date(Date.parse(now) + this.#loanDays * DAY_MS).toISOString(),
    };
    this.#loans.push(loan);
    this.#markChanged(collection);
    return { outcome: LENT, loan: this.#loanView(loan) };
  }

  /**
   * Return a Copy of the Book with this ISBN. One Borrower has it out: { outcome: "returned", loan }.
   * More than one: { outcome: "choose loan", loans } (return with returnLoan once one is chosen).
   * None, or not an ISBN: { outcome: "refused", reason }.
   */
  returnIsbn(text, now) {
    const isbn = toIsbn13(text);
    if (!isbn) return refused("That's not an ISBN.");
    const out = this.#outLoans().filter(l => this.#loanIsbn(l) === isbn);
    if (!out.length) return refused("No copy of that book is on loan.");
    if (out.length > 1) return { outcome: CHOOSE_LOAN, loans: out.map(l => this.#loanView(l)) };
    return this.returnLoan(out[0].id, now);
  }

  returnLoan(loanId, now) {
    const loan = this.#loanOrThrow(loanId);
    if (loan.returnedAt) return refused("That copy has already been returned.");
    loan.returnedAt = now;
    this.#markLoanChanged(loan);
    return { outcome: RETURNED, loan: this.#loanView(loan) };
  }

  /** Undo a Loan just made: it's removed as if it never happened. */
  undoLend(loanId) {
    const loan = this.#loanOrThrow(loanId);
    this.#loans = this.#loans.filter(l => l !== loan);
    this.#markLoanChanged(loan);
    return done();
  }

  /** Undo a return just made: the Copy is out again. */
  undoReturn(loanId) {
    const loan = this.#loanOrThrow(loanId);
    delete loan.returnedAt;
    this.#markLoanChanged(loan);
    return done();
  }

  /** Change when a Loan's Copy is due back (an ISO date and time). */
  setDueDate(loanId, dueAt) {
    const loan = this.#loanOrThrow(loanId);
    if (Number.isNaN(Date.parse(dueAt))) return refused("That isn't a date.");
    if (Date.parse(dueAt) < Date.parse(loan.lentAt)) return refused("A Loan can't be due before it was lent.");
    if (dueAt !== loan.dueAt) this.#markLoanChanged(loan);
    loan.dueAt = dueAt;
    return done();
  }

  /** How many Copies of a Book are on Loan now. */
  onLoan(collectionId, bookId) {
    return this.#outLoans().filter(l => l.collectionId === collectionId && l.bookId === bookId).length;
  }

  /** Every Loan still out, overdue first, then by Due date. Each has { overdue } as of now. */
  currentLoans(now) {
    return this.#outLoans().map(l => this.#loanView(l, now))
      .sort((a, b) => (b.overdue - a.overdue) || a.dueAt.localeCompare(b.dueAt));
  }

  /** { out, overdue }: how many Copies are on Loan, and how many of those are overdue, as of now. */
  loanCounts(now) {
    const out = this.#outLoans();
    return { out: out.length, overdue: out.filter(l => Date.parse(l.dueAt) < Date.parse(now)).length };
  }

  /** A Book's Loans, current and past, newest first. */
  bookLoans(collectionId, bookId, now) {
    return this.#loans.filter(l => l.collectionId === collectionId && l.bookId === bookId)
      .map(l => this.#loanView(l, now)).sort((a, b) => b.lentAt.localeCompare(a.lentAt));
  }

  /** A Borrower's Loans, current and past, newest first. */
  borrowerLoans(borrowerId, now) {
    return this.#loans.filter(l => l.borrowerId === borrowerId)
      .map(l => this.#loanView(l, now)).sort((a, b) => b.lentAt.localeCompare(a.lentAt));
  }

  /** Every Loan, current and past, oldest first: for the Export. */
  allLoans(now) {
    return this.#loans.map(l => this.#loanView(l, now));
  }

  // ---- Inside ----------------------------------------------------------------------

  #outLoans() {
    return this.#loans.filter(l => !l.returnedAt);
  }

  /** A Loan as callers see it, with the Book's current Title, ISBN and Collection name where it still exists. */
  #loanView(loan, now) {
    const collection = this.#findCollection(loan.collectionId);
    const book = collection?.books.find(b => b.id === loan.bookId);
    return {
      ...copy(loan),
      title: book?.details.title || loan.title || "",
      isbn: book?.isbn ?? loan.isbn,
      collectionName: collection?.name ?? "",
      overdue: Boolean(now) && !loan.returnedAt && Date.parse(loan.dueAt) < Date.parse(now),
    };
  }

  #loanIsbn(loan) {
    return this.#findCollection(loan.collectionId)?.books.find(b => b.id === loan.bookId)?.isbn ?? loan.isbn;
  }

  /** A Loan changing changes its Collection's Export (the On loan column and the Loans sheet). */
  #markLoanChanged(loan) {
    const collection = this.#findCollection(loan.collectionId);
    if (collection) this.#markChanged(collection);
  }

  #loanOrThrow(id) {
    const loan = this.#loans.find(l => l.id === id);
    if (!loan) throw new Error(`No Loan with id ${id}`);
    return loan;
  }

  #borrowerOrThrow(id) {
    const borrower = this.#borrowers.find(b => b.id === id);
    if (!borrower) throw new Error(`No Borrower with id ${id}`);
    return borrower;
  }

  #borrowerProblem(details, except) {
    if (!details.name) return "Give the Borrower a name first.";
    if (this.#borrowers.some(b => b !== except && sameText(b.name, details.name))) {
      return `There's already a Borrower called ${details.name}. Add something to tell them apart, such as a surname.`;
    }
    return null;
  }

  #findCollection(id) {
    return this.#collections.find(c => c.id === id);
  }

  #collectionOrThrow(id) {
    const collection = this.#findCollection(id);
    if (!collection) throw new Error(`No Collection with id ${id}`);
    return collection;
  }

  #bookOrThrow(collection, id) {
    const book = collection.books.find(b => b.id === id);
    if (!book) throw new Error(`No Book with id ${id} in Collection ${collection.id}`);
    return book;
  }

  #otherCollectionsWith(collection, isbn) {
    return this.#collections.filter(c => c !== collection && c.books.some(b => b.isbn === isbn)).map(c => c.name);
  }

  /** Why this Book can't be saved in this Collection as it stands, or null. except: the Book being edited. */
  #bookProblem(collection, isbnText, isbn, details, except) {
    if (cleanText(isbnText) && !isbn) return "That's not an ISBN. Check the number, or leave it blank and type the Title.";
    if (!isbn && !details.title) return "A Book needs an ISBN or a Title.";
    if (isbn && collection.books.some(b => b !== except && b.isbn === isbn)) {
      return `That ISBN is already in this ${this.collectionWord().one}. Scan it again to add a copy.`;
    }
    return null;
  }

  /** Note that a Collection changed since its Export (if it has one): its next Export would look different. */
  #markChanged(collection) {
    if (collection.exportedAt) collection.changedSinceExport = true;
  }

  /** A change to the Fields alters every Collection sheet's columns, so every Collection has changed. */
  #markAllChanged() {
    for (const collection of this.#collections) this.#markChanged(collection);
  }

  #findField(id) {
    const field = this.#fields.find(f => f.id === id);
    if (!field) throw new Error(`No Field with id ${id}`);
    return field;
  }

  #fieldNameProblem(name, except) {
    if (!name) return "Give the Field a name first.";
    if (this.#fields.some(f => f !== except && sameText(f.name, name))) return `There's already a Field called ${name}.`;
    return null;
  }

  #cleanDetails(details) {
    const clean = noDetails();
    for (const key of DETAILS) clean[key] = cleanText(details[key]);
    return clean;
  }

  /** Keep only non-blank values for Fields that exist, trimmed. */
  #cleanValues(values) {
    const clean = {};
    for (const field of this.#fields) {
      const value = cleanText(values[field.id]);
      if (value) clean[field.id] = value;
    }
    return clean;
  }

  #growPickLists(values) {
    for (const field of this.#fields) if (values[field.id]) this.#addPick(field, values[field.id]);
  }

  /** Add a value to a Field's Pick list unless it's already there (ignoring case). True if added. */
  #addPick(field, value) {
    const clean = cleanText(value);
    if (!clean || field.picks.some(p => sameText(p, clean))) return false;
    field.picks.push(clean);
    return true;
  }
}
