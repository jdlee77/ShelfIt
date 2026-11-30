// App shell: draws the screens and passes every tap to the Inventory record,
// then saves the record with the Store after every change.
import {
  InventoryRecord, REFUSED, COPY_ADDED, NEW_BOOK, LOOKUP_PENDING, LOOKUP_FOUND, LOOKUP_NOT_FOUND,
  NOT_EXPORTED, EXPORTED, CHANGED_SINCE_EXPORT,
} from "./inventory-record.js";
import { openStore } from "./store.js";
import { buildExport, encodeXlsx, exportFileName, XLSX_TYPE } from "./export-builder.js";
import { createScanner } from "./scanner.js";
import { lookUpIsbn, FOUND, NOT_FOUND } from "./lookup.js";
import { toIsbn13 } from "./isbn.js";
import { PURPOSES } from "./purposes.js";
import { settingsScreen } from "./settings-screen.js";
import { shareOrDownload, downloadFile, SHARED, CANCELLED, SHARE_FAILED } from "./files.js";
import { el, messageLine, plural, question } from "./dom.js";
import { startOffline, keepStoredData, UPDATING } from "./offline.js";
import { homeScreenPrompt } from "./install-prompt.js";
import { tourScreen, tourOffer, madeBy } from "./tour.js";
import { loanScreens } from "./loans-screens.js";
import { phoneScanner } from "./phone-scanner.js";
import { createFrame } from "./layout.js";
import { datasetSection, saveDatasetButton } from "./dataset-screen.js";

const main = document.querySelector("main");

let store;
let record;
let scanner;
let loans; // the Loans screens (see loans-screens.js)
let phones; // the Phone scanner (see phone-scanner.js)
let frame; // the band (phone) or sidebar (computer) around every screen (see layout.js)
// While adding Books to a Collection: { collectionId, by: "scan" | "typing", pending, copyNotice, lastBookId }.
// pending: what the Book form or the "not an ISBN" screen shows: { isbn, at, alsoIn } for a new
// ISBN read, { notIsbn: text } for a code that isn't an ISBN, { typed: true } when typing; null
// while the camera is looking. copyNotice: the last "now 3 copies" note, with what Undo needs.
// lastBookId: the Book saved or counted last, marked in the scan list.
let adding = null;
// A notice to show on the next screen drawn after leaving this one (e.g. "Deleted the Box ...").
let nextNotice = null;
let lookingUp = false; // a round of Lookup for Books saved without signal is under way
let lookAgain = false; // asked for another round while one was under way (e.g. back online mid-round)

// How the Book form differs when scanning and when typing.
const ADDING_BY = {
  scan: { saveAndNext: "Save & scan next", leave: "Back to camera",
    next: () => resumeScanning(), onLeave: () => resumeScanning() },
  typing: { saveAndNext: "Save & type next", leave: "Cancel",
    next: collectionId => startTyping(collectionId), onLeave: () => { stopAdding(); render(); } },
};

start();

async function start() {
  // A new version waiting from an earlier visit takes over first; the page reloads by itself.
  if (await startOffline({ isSafeToSwitch }) === UPDATING) return;
  try {
    store = await openStore();
    record = InventoryRecord.fromJSON(await store.load());
  } catch (error) {
    main.replaceChildren(el("p", { role: "alert", class: "error" },
      "shelfit can't use this browser's storage, so nothing could be loaded or saved. "
      + "Try opening it in Safari or Chrome, outside a private window."));
    console.error(error);
    return;
  }
  const camera = createScanner({ onRead });
  phones = phoneScanner({
    app: "shelfit", scanner: camera, deliver: handleRead, render,
    target: scanTarget,
    notReady: () => `Open a ${record.collectionWord().one} on the computer and tap Scan${record.loansOn() ? ", or open Lend or Return" : ""}.`,
    backLink: () => el("a", { href: "#", class: "back" }, `All ${record.collectionWord().many}`),
  });
  scanner = phones.scanner; // the camera, or a linked phone standing in for it
  frame = createFrame();
  loans = loanScreens({
    record: () => record, save, render, scanner, lookUpMissing, askBeforeDeleting, formatDate,
    useMyPhoneButton: () => phones.useMyPhoneButton(),
    formArea: (...children) => phones.formArea(...children),
    leaveWith(notice, hash) {
      nextNotice = notice;
      if (location.hash === hash) { render(notice && { notice }); nextNotice = null; } else location.hash = hash;
    },
  });
  addEventListener("hashchange", () => {
    stopAdding();
    render(nextNotice && { notice: nextNotice });
    nextNotice = null;
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && location.hash.startsWith("#phone/")) { render(); scanner.scan(); return; }
    if (!document.hidden) return lookUpMissing();
    // Don't leave the camera running when the phone switches to another app.
    if (adding?.by !== "scan") return;
    scanner.stop();
    if (!adding.pending) stopAdding();
    render();
  });
  // Books saved without signal are looked up as soon as there's a connection again.
  addEventListener("online", () => lookUpMissing());
  render();
  lookUpMissing();
}

// ---- Screens -------------------------------------------------------------------

/** Draw the screen for the current address. message: an error to show, or { notice }. */
function render(message) {
  // #c/<collection id>, #c/<collection id>/details, #c/<collection id>/book/<book id>
  const [, collectionId, page, bookId] = location.hash.match(/^#c\/([^/]+)(?:\/(details|book)(?:\/([^/]+))?)?$/) ?? [];
  const collection = collectionId && record.collection(decodeURIComponent(collectionId));
  const book = collection && page === "book" && record.book(collection.id, decodeURIComponent(bookId ?? ""));
  const tourStep = location.hash.match(/^#help(?:\/(\d+))?$/);
  const phoneScreen = phones.screenFor(location.hash, message);
  const loanScreen = !phoneScreen && record.purpose() && loans.screenFor(location.hash, message);
  const screen = phoneScreen ? phoneScreen
    : tourStep ? tourScreen(Number(tourStep[1] ?? 1), record.collectionWord(), { loans: record.loansOn() })
    : location.hash === "#settings" ? settingsScreen({ record, save, render, message, phoneSection: phones.settingsSection(),
      datasetSection: datasetSection({ record: () => record, save, render, replace: replaceRecord }) })
    : location.hash === "#export" ? exportScreen(message)
    : !record.purpose() ? purposeScreen()
    : loanScreen ? loanScreen
    : !collection ? collectionListScreen(message)
    : page === "details" ? collectionDetailsScreen(collection, message)
    : book ? bookEditScreen(collection, book, message)
    : adding?.collectionId !== collection.id ? collectionScreen(collection, message)
    : adding.pending?.notIsbn !== undefined ? notIsbnScreen(collection, adding.pending.notIsbn)
    : adding.pending ? bookFormScreen(collection, adding.pending, message)
    : scanScreen(collection, message);
  main.replaceChildren(...screen);
  main.querySelector("[autofocus]")?.focus();
  phones.afterRender();
  const purposeChosen = Boolean(record.purpose());
  frame.update(main, {
    appName: "shelfit",
    groupsHeading: purposeChosen ? record.collectionWord().many : "Collections",
    groups: record.collections().map(c => ({ href: collectionLink(c), name: c.name, count: c.books.length })),
    places: [
      ...(purposeChosen && record.loansOn() ? [{ href: "#loans", label: "Loans" }] : []),
      { href: "#phone", label: phones.isLinked() ? "Phone scanner · linked" : "Phone scanner" },
      { href: "#export", label: "Export" },
      { href: "#help", label: "Help" },
      { href: "#settings", label: "Settings" },
    ],
  });
}

/** First open: what shelfit is for. Sets the words it uses and a few starter Fields. */
function purposeScreen() {
  const choices = PURPOSES.map(purpose => {
    const button = el("button", { type: "button", class: "purpose-choice" },
      el("span", { class: "name" }, purpose.name),
      el("span", { class: "small" }, purpose.fields.length
        ? `${purpose.many} · ${purpose.fields.join(", ")}` : `${purpose.many} · no starter Fields`));
    button.addEventListener("click", async () => {
      record.setPurpose(purpose.id);
      if (await save()) render();
    });
    return el("li", {}, button);
  });
  return [
    el("h1", {}, "What are you using shelfit for?"),
    el("p", {}, "This sets the words shelfit uses, such as Box or Shelf, and adds a few starter Fields. "
      + "You can change it any time in Settings."),
    el("ul", { class: "purposes" }, ...choices),
    madeBy(),
  ];
}

function collectionListScreen(message) {
  const { one, many } = record.collectionWord();
  const collections = record.collections();
  const nameInput = el("input", { id: "collection-name", name: "name", autocomplete: "off", enterkeyhint: "done" });
  const form = el("form", { class: "add" },
    el("label", { for: "collection-name" }, `${one} name`),
    el("div", { class: "row" }, nameInput, el("button", { type: "submit" }, `Create ${one}`)));
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const result = record.createCollection(nameInput.value, new Date().toISOString());
    if (result.outcome === REFUSED) return render(result.reason);
    if (!(await save())) return;
    // Now there's data worth keeping, ask the browser to keep it (asked in answer to a tap, as some
    // browsers want). A refusal is fine: the Export reminder still covers unsent Collections.
    keepStoredData();
    location.hash = collectionLink(result.collection);
  });

  const list = collections.length
    ? el("ul", { class: "kits" }, ...collections.map(collection => el("li", {},
      el("a", { href: collectionLink(collection) },
        el("span", { class: "name" }, collection.name),
        el("span", { class: "count" }, bookCount(collection)),
        exportStatusLine(collection)))))
    : el("p", { class: "empty" }, `No ${many} yet. Create one to start counting Books.`);

  // The Export is the only copy off the phone (ADR 0001), so say what still needs sending.
  const needing = record.collectionsNeedingExport();
  const reminder = needing > 0 && el("p", { class: "note reminder" },
    `${count(needing, one, many)} not exported yet or changed since export. `
    + "The Export is the only copy that leaves this phone.");

  const exportButton = el("button", { type: "button", class: "export" }, "Export");
  exportButton.disabled = collections.length === 0;
  exportButton.addEventListener("click", () => { location.hash = "#export"; });
  const bottom = record.loansOn()
    ? el("div", { class: "main-buttons" }, el("a", { href: "#loans", class: "button secondary" }, "Loans"), exportButton)
    : exportButton;

  return [
    el("nav", { class: "top" }, phones.topBarLink(), el("a", { href: "#help" }, "Help"), el("a", { href: "#settings" }, "Settings")),
    el("h1", {}, many), messageLine(message), tourOffer(), homeScreenPrompt({ count: collections.length, word: record.collectionWord() }),
    reminder || "", record.loansOn() ? loans.mainScreenLine() : "", form, list, bottom, madeBy(),
  ];
}

/** Choose the Collections to include, then hand the workbook off through Share (or download it). */
function exportScreen(message) {
  const { one, many } = record.collectionWord();
  const collections = record.collections();
  const boxes = collections.map(collection => {
    const box = el("input", { type: "checkbox", id: `export-${collection.id}`, value: collection.id });
    box.checked = true;
    return box;
  });
  const exportButton = el("button", { type: "submit", class: "export" }, "Export");
  const ticked = el("p", { class: "small" });
  const problemSlot = el("div", { class: "problem-slot" });
  let sharing = false; // while the Share menu is open, another tap would make a second file
  const chosen = () => boxes.filter(b => b.checked).map(b => b.value);
  const showCount = () => {
    ticked.textContent = `${chosen().length} of ${count(collections.length, one, many)} ticked.`;
    exportButton.disabled = sharing || chosen().length === 0;
  };
  showCount();

  const form = el("form", { class: "stack-form" },
    el("ul", { class: "export-kits" }, ...collections.map((collection, i) => el("li", {},
      boxes[i],
      el("label", { for: boxes[i].id },
        el("span", { class: "name" }, collection.name), " ",
        el("span", { class: "count" }, bookCount(collection)),
        exportStatusLine(collection))))),
    ticked, exportButton, problemSlot);
  form.addEventListener("change", showCount);
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (sharing) return;
    const collectionIds = chosen();
    const now = new Date();
    const name = exportFileName(now);
    const bytes = encodeXlsx(buildExport(record, collectionIds));
    problemSlot.replaceChildren();
    sharing = true;
    showCount();
    // Build and hand off straight away: phones only open Share in answer to a tap.
    const outcome = await shareOrDownload(bytes, name, XLSX_TYPE);
    sharing = false;
    showCount();
    if (outcome === CANCELLED) return render({ notice: `Share was closed, so nothing was sent. The ${many} are not marked exported.` });
    if (outcome === SHARE_FAILED) {
      // Downloading needs a fresh tap: the phone may silently block one that comes later.
      return problemSlot.replaceChildren(question({
        text: "Share couldn't send the file, so nothing was sent. Download it instead? "
          + "You can then send it from your phone's Files app.",
        yes: "Download instead", no: "Cancel",
        onYes: () => { downloadFile(bytes, name, XLSX_TYPE); recordExport(collectionIds, now, name, "Downloaded"); },
        onNo: () => problemSlot.replaceChildren(),
      }).element);
    }
    recordExport(collectionIds, now, name, outcome === SHARED ? "Shared" : "Downloaded");
  });

  return [
    el("a", { href: "#", class: "back" }, `All ${many}`),
    el("h1", {}, "Export"),
    el("p", { class: "small" }, `Tick the ${many} to include. Export makes one Excel workbook and opens your phone's `
      + "Share menu, to send it by email, Teams, Drive and so on. Where Share isn't available, it downloads."),
    messageLine(message),
    collections.length ? form : el("p", { class: "empty" }, `No ${many} to export yet.`),
    el("h2", {}, "Dataset file"),
    el("p", { class: "small" }, `To share your ${many} with someone who uses shelfit, or move them to another device, `
      + "save a dataset file: everything, Borrowers and Loans included, in one small .json file. They load it in Settings."),
    ...saveDatasetButton({ record: () => record, render }),
  ];
}

function collectionScreen(collection, message) {
  const { one, many } = record.collectionWord();
  const scanButton = el("button", { type: "button", class: "scan" }, "Scan");
  scanButton.addEventListener("click", () => {
    adding = { collectionId: collection.id, by: "scan", pending: null };
    render();
    scanner.scan();
  });
  const typeButton = el("button", { type: "button", class: "secondary wide" }, "Type an ISBN or title");
  typeButton.addEventListener("click", () => startTyping(collection.id));

  const waiting = collection.books.filter(b => b.lookup === LOOKUP_PENDING).length;
  const lookUpButton = waiting > 0 && el("button", { type: "button", class: "secondary wide" },
    `Look up missing titles (${waiting})`);
  lookUpButton && lookUpButton.addEventListener("click", () => lookUpMissing({ report: true }));

  const books = collection.books.length
    ? el("ol", { class: "items books" }, ...collection.books.map(book => bookRow(collection, book)))
    : el("p", { class: "empty" }, "No Books yet. Scan one, or type an ISBN or title.");

  return [
    el("nav", { class: "top split" },
      el("a", { href: "#", class: "back" }, `All ${many}`),
      el("a", { href: `${collectionLink(collection)}/details` }, `Edit ${one}`)),
    phones.formArea(
      el("h1", {}, collection.name),
      el("p", { class: "meta" }, `Created ${formatDate(collection.createdAt)} · ${bookCount(collection)}`),
      collection.notes ? el("p", { class: "kit-notes" }, collection.notes) : "",
      messageLine(message),
      scanButton,
      typeButton),
    lookUpButton || "",
    books,
  ];
}

/** One Book in a list: title, copies, author, ISBN and loans; opens the Book to edit. latest: marked as the last scanned. */
function bookRow(collection, book, latest = false) {
  return el("li", { class: latest ? "latest" : "" },
    el("a", { href: bookLink(collection, book), "aria-label": `Edit ${bookName(book)}` },
      el("span", { class: book.details.title ? "title" : "title missing" }, bookTitle(book)),
      latest ? el("span", { class: "latest-tag" }, "Latest") : "",
      el("span", { class: "copies" }, `× ${book.copies}`),
      el("span", { class: "when" }, [book.details.author, book.isbn && `ISBN ${book.isbn}`,
        record.onLoan(collection.id, book.id) && `${record.onLoan(collection.id, book.id)} on loan`].filter(Boolean).join(" · "))));
}

/**
 * While a phone scans for this computer: the Collection's Books, newest first, with the one saved
 * or counted last at the top and marked.
 */
function scanList(collection) {
  const last = adding.lastBookId;
  const books = [...collection.books].reverse().sort((a, b) => (b.id === last) - (a.id === last));
  return el("section", { class: "scan-list", "aria-label": `Books in ${collection.name}` },
    el("h2", {}, `${collection.name} · ${bookCount(collection)}`),
    books.length
      ? el("ol", { class: "items books" }, ...books.map(book => bookRow(collection, book, book.id === last)))
      : el("p", { class: "empty" }, "Nothing scanned yet. Scan with your phone; each Book appears here."));
}

function scanScreen(collection, message) {
  const { one } = record.collectionWord();
  const back = el("button", { type: "button", class: "secondary" }, `Back to ${one}`);
  back.addEventListener("click", () => { stopAdding(); render(); });
  const notice = adding.copyNotice;
  let noticeLine = "";
  if (notice) {
    const undo = el("button", { type: "button", class: "secondary small-button" }, "Undo");
    undo.addEventListener("click", () => undoCopy(collection));
    noticeLine = el("div", { role: "status", class: "notice copy-notice" },
      el("span", {}, notice.text), undo);
  }
  return [
    el("p", { class: "meta" }, `${one}: ${collection.name}`),
    el("h1", {}, "Scan Books"),
    messageLine(message),
    noticeLine,
    scanner.element,
    phones.useMyPhoneButton(),
    back,
    phones.isLinked() ? scanList(collection) : "",
  ];
}

/** A code was read that isn't an ISBN (a price sticker, a library label): say so, and offer a way on. */
function notIsbnScreen(collection, text) {
  const { one } = record.collectionWord();
  const again = el("button", { type: "button" }, "Scan again");
  again.addEventListener("click", () => resumeScanning());
  const type = el("button", { type: "button", class: "secondary" }, "Type the title");
  type.addEventListener("click", () => { scanner.stop(); startTyping(collection.id); });
  return [phones.formArea(
    el("p", { class: "meta" }, `${one}: ${collection.name}`),
    el("h1", {}, "That's not an ISBN"),
    el("p", { role: "alert", class: "error" }, `The code read was ${text}.`),
    el("p", {}, "A book's ISBN barcode starts with 978 or 979 and is usually on the back cover. "
      + "Price stickers and library labels aren't ISBNs. A book with no ISBN can be typed in."),
    el("div", { class: "buttons stack-form" }, again, type),
  )];
}

function bookFormScreen(collection, pending, message) {
  const { one } = record.collectionWord();
  const mode = ADDING_BY[adding.by];
  const saveAndNext = el("button", { type: "submit" }, mode.saveAndNext);
  const saveOnly = el("button", { type: "button", class: "secondary" }, "Save");
  const leave = el("button", { type: "button", class: "secondary" }, mode.leave);
  const form = bookForm({
    isbn: pending.isbn ?? "", details: {}, values: record.startingValues(collection.id),
    focus: adding.by === "typing" ? "isbn" : null, buttons: [saveAndNext, saveOnly, leave],
  });
  // A scanned ISBN is looked up straight away; a typed one as soon as it's a whole ISBN.
  if (pending.isbn) form.lookUp(pending.isbn);

  async function saveBook(thenNext) {
    const isbn = form.isbn();
    const at = pending.at ?? new Date().toISOString();
    // A typed ISBN already in this Collection adds a Copy, just as scanning it would.
    if (isbn && adding.by === "typing" && toIsbn13(isbn)) {
      const scan = record.scanIsbn(collection.id, isbn, at);
      if (scan.outcome === COPY_ADDED) {
        if (!(await save())) return;
        if (adding) adding.lastBookId = scan.book.id;
        return finishAdding(collection, thenNext, { notice: copyText(scan.book) });
      }
    }
    const result = record.addBook(collection.id, { isbn, details: form.details(), values: form.values(), lookup: form.lookupState() }, at);
    if (form.stopFor(result)) return;
    if (!(await save())) return;
    if (adding) adding.lastBookId = result.book.id;
    finishAdding(collection, thenNext);
  }
  form.element.addEventListener("submit", event => { event.preventDefault(); saveBook(true); });
  saveOnly.addEventListener("click", () => saveBook(false));
  leave.addEventListener("click", () => mode.onLeave());

  return [phones.formArea(
    el("p", { class: "meta" }, `${one}: ${collection.name}`),
    el("h1", {}, "New Book"),
    pending.alsoIn?.length ? el("p", { class: "note" }, `Also in ${listOf(pending.alsoIn)}.`) : "",
    messageLine(message),
    form.element,
  )];
}

/** After a Book is saved: go on to the next one, or back to the Collection. */
function finishAdding(collection, thenNext, message) {
  // A Book saved before its Lookup answered is looked up now, not only the next time shelfit opens.
  lookUpMissing();
  // A second quick tap may land after the first has already left the form.
  if (!thenNext || !adding) { stopAdding(); return render(message); }
  if (adding.by === "scan") return resumeScanning();
  startTyping(collection.id, message);
}

/** Change a Book's details, Fields or Copies, or delete it. */
function bookEditScreen(collection, book, message) {
  const { one } = record.collectionWord();
  let copies = book.copies;
  const copiesShown = el("output", { id: "book-copies", "aria-live": "polite" }, String(copies));
  const fewer = el("button", { type: "button", class: "secondary stepper", "aria-label": "One fewer copy" }, "−");
  const more = el("button", { type: "button", class: "secondary stepper", "aria-label": "One more copy" }, "+");
  const deleteSlot = el("div", {});
  more.addEventListener("click", () => { copies++; copiesShown.textContent = String(copies); });
  fewer.addEventListener("click", () => {
    if (copies > 1) { copies--; copiesShown.textContent = String(copies); return; }
    // Down to none: that's deleting the Book, so ask.
    deleteSlot.replaceChildren(deleteQuestion());
  });

  const saveButton = el("button", { type: "submit" }, "Save changes");
  const cancel = el("a", { href: collectionLink(collection), class: "button secondary" }, "Cancel");
  const form = bookForm({
    isbn: book.isbn ?? "", details: book.details, values: book.values ?? {}, lookupState: book.lookup,
    buttons: [saveButton, cancel],
    copies: el("div", { class: "copies-row" }, el("label", { for: "book-copies" }, "Copies"), fewer, copiesShown, more),
  });
  form.element.addEventListener("submit", async event => {
    event.preventDefault();
    const result = record.editBook(collection.id, book.id, { isbn: form.isbn(), details: form.details(), values: form.values() });
    if (form.stopFor(result)) return;
    const copiesResult = record.setCopies(collection.id, book.id, copies);
    if (form.stopFor(copiesResult)) return;
    // What Lookup found while the form was open is kept too (it only fills blank details).
    if (form.lookupState() !== LOOKUP_PENDING && record.book(collection.id, book.id).isbn) {
      record.applyLookup(collection.id, book.id, record.book(collection.id, book.id).isbn,
        { outcome: form.lookupState(), details: form.details() });
    }
    if (await save()) location.hash = collectionLink(collection);
  });

  const deleteQuestion = () => question({
    label: "Are you sure?", text: [el("strong", {}, "Are you sure? "), `This deletes ${bookName(book)} from ${collection.name}.`],
    yes: "Yes, delete it", no: "Keep it",
    async onYes() {
      const result = record.deleteBook(collection.id, book.id);
      if (result.outcome === REFUSED) return render(result.reason);
      if (!(await save())) return;
      nextNotice = `Deleted ${bookName(book)} from ${collection.name}.`;
      location.hash = collectionLink(collection);
    },
    onNo: () => deleteSlot.replaceChildren(),
  }).element;
  const deleteButton = el("button", { type: "button", class: "danger" }, "Delete Book");
  deleteButton.addEventListener("click", () => deleteSlot.replaceChildren(deleteQuestion()));

  return [
    el("p", { class: "meta" }, `${one}: ${collection.name}`),
    el("h1", {}, "Edit Book"),
    el("p", { class: "meta" }, "First scanned ", el("time", { datetime: book.firstScannedAt }, formatDateTime(book.firstScannedAt))),
    messageLine(message),
    form.element,
    ...(record.loansOn() ? loans.bookPanel(collection, book) : []),
    el("h2", {}, "Delete"),
    el("p", { class: "small" }, `To move this Book to another ${one}, delete it here, then scan it into that ${one}.`),
    deleteButton,
    deleteSlot,
  ];
}

/** Rename a Collection, edit its Notes, or delete it (after an "Are you sure?" on the page). */
function collectionDetailsScreen(collection, message) {
  const { one } = record.collectionWord();
  const nameInput = el("input", { id: "collection-name", autocomplete: "off", enterkeyhint: "done" });
  nameInput.value = collection.name;
  const notesBox = el("textarea", { id: "collection-notes", rows: "4" });
  notesBox.value = collection.notes ?? "";
  const problemSlot = el("div", { class: "problem-slot" });
  const form = el("form", { class: "stack-form" },
    el("label", { for: "collection-name" }, `${one} name`), nameInput,
    el("label", { for: "collection-notes" }, "Notes"),
    el("p", { class: "small" }, `Optional. Notes go at the top of this ${one}'s sheet in the Export, and in the Summary.`),
    notesBox,
    problemSlot,
    el("div", { class: "buttons" },
      el("button", { type: "submit" }, "Save changes"),
      el("a", { href: collectionLink(collection), class: "button secondary" }, "Cancel")));
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const result = record.renameCollection(collection.id, nameInput.value);
    // Show the refusal in place, so the Notes typed so far stay on the form.
    if (result.outcome === REFUSED) return problemSlot.replaceChildren(el("p", { role: "alert", class: "error" }, result.reason));
    record.setCollectionNotes(collection.id, notesBox.value);
    if (await save()) location.hash = collectionLink(collection);
  });
  nameInput.addEventListener("input", () => problemSlot.replaceChildren());

  const deleteCollection = askBeforeDeleting({
    button: `Delete ${one}`,
    text: [`This deletes ${collection.name} and its ${bookCount(collection)} from this phone. `
      + "It can't be undone; Export first if you need a copy.", unsentWarning(collection)],
    yes: `Yes, delete ${collection.name}`,
    async onYes() {
      const result = record.deleteCollection(collection.id);
      if (result.outcome === REFUSED) return render(result.reason);
      if (!(await save())) return;
      nextNotice = `Deleted the ${one} ${collection.name}.`;
      location.hash = "#";
    },
  });

  return [
    el("a", { href: collectionLink(collection), class: "back" }, collection.name),
    el("h1", {}, `Edit ${one}`),
    messageLine(message),
    form,
    el("h2", {}, "Delete"),
    ...deleteCollection,
  ];
}

/**
 * A delete button that first asks "Are you sure?" on the page, with "Keep it" to back out.
 * Returns the elements to place on the screen.
 */
function askBeforeDeleting({ button, text, yes, onYes }) {
  const deleteButton = el("button", { type: "button", class: "danger" }, button);
  const slot = el("div", {});
  deleteButton.addEventListener("click", () => {
    const ask = question({
      label: "Are you sure?", text: [el("strong", {}, "Are you sure? "), text], yes, no: "Keep it", onYes,
      onNo: () => { slot.replaceChildren(); deleteButton.hidden = false; deleteButton.focus(); },
    });
    ask.yesButton.classList.add("danger");
    deleteButton.hidden = true;
    slot.replaceChildren(ask.element);
    ask.noButton.focus();
  });
  return [deleteButton, slot];
}

/**
 * The Book form shared by new and saved Books: the ISBN, the Book details, any Copies control,
 * then each Field, then the buttons, with room above the buttons for a refusal. lookUp(isbn) asks
 * the book databases and fills in only the details still blank.
 */
function bookForm({ isbn, details, values, buttons, focus = null, copies = "", lookupState }) {
  const text = (id, label, value, attrs = {}) => {
    const input = el("input", { id, autocomplete: "off", ...attrs, ...(focus === id.replace("book-", "") && { autofocus: "" }) });
    input.value = value ?? "";
    return { input, element: el("div", { class: "field-input" }, el("label", { for: id }, label), input) };
  };
  const isbnInput = text("book-isbn", "ISBN", isbn, { inputmode: "numeric", enterkeyhint: "next", spellcheck: "false" });
  const inputs = {
    title: text("book-title", "Title", details.title, { enterkeyhint: "next" }),
    author: text("book-author", "Author", details.author, { enterkeyhint: "next" }),
    publisher: text("book-publisher", "Publisher", details.publisher, { enterkeyhint: "next" }),
    year: text("book-year", "Year", details.year, { inputmode: "numeric", enterkeyhint: "next" }),
  };
  const lookupLine = el("p", { class: "small lookup-line", role: "status" });
  let state = lookupState ?? (isbn ? LOOKUP_PENDING : undefined);
  let asked = null; // the ISBN last sent to Lookup, so an answer for an older one is ignored
  const fieldInputs = record.fields().map(field => fieldInput(field, values[field.id] ?? ""));
  const problemSlot = el("div", { class: "problem-slot" });
  const element = el("form", { class: "stack-form" },
    isbnInput.element, lookupLine,
    ...Object.values(inputs).map(i => i.element),
    copies,
    ...fieldInputs.map(f => f.element),
    problemSlot,
    el("div", { class: "buttons" }, ...buttons));

  async function lookUp(isbn13) {
    asked = isbn13;
    if (!navigator.onLine) {
      state = LOOKUP_PENDING;
      lookupLine.textContent = "No signal: it will be saved with its ISBN and looked up later.";
      return;
    }
    lookupLine.textContent = "Looking up this ISBN…";
    const result = await lookUpIsbn(isbn13);
    if (asked !== isbn13 || !element.isConnected) return;
    if (result.outcome === FOUND) {
      for (const [key, { input }] of Object.entries(inputs)) if (!input.value.trim()) input.value = result.details[key];
      state = LOOKUP_FOUND;
      lookupLine.textContent = "Details found. Check them, then save.";
    } else if (result.outcome === NOT_FOUND) {
      state = LOOKUP_NOT_FOUND;
      lookupLine.textContent = "Not found: type the Title.";
    } else {
      state = LOOKUP_PENDING;
      lookupLine.textContent = "Couldn't reach the book databases: it will be looked up later.";
    }
  }
  // A typed ISBN is looked up as soon as it's a whole, valid one.
  isbnInput.input.addEventListener("input", () => {
    problemSlot.replaceChildren();
    const isbn13 = toIsbn13(isbnInput.input.value);
    if (isbn13 && isbn13 !== asked) lookUp(isbn13);
    if (!isbn13) { asked = null; lookupLine.textContent = ""; state = undefined; }
  });
  if (state === LOOKUP_NOT_FOUND) lookupLine.textContent = "Not found in the book databases: type the details.";
  if (state === LOOKUP_PENDING && lookupState) lookupLine.textContent = "Not looked up yet: it will be when there's signal.";

  return {
    element,
    lookUp,
    isbn: () => isbnInput.input.value.trim(),
    details: () => Object.fromEntries(Object.entries(inputs).map(([key, { input }]) => [key, input.value])),
    values: () => Object.fromEntries(fieldInputs.map(f => [f.fieldId, f.input.value])),
    lookupState: () => state,
    /** If the Inventory record didn't save, show why and return true. Everything typed stays on the form. */
    stopFor(result) {
      if (result.outcome !== REFUSED) return false;
      problemSlot.replaceChildren(el("p", { role: "alert", class: "error" }, result.reason));
      problemSlot.scrollIntoView?.({ block: "center" });
      return true;
    },
  };
}

/**
 * One Field on the Book form: a text box with its Pick list below as choices to tap,
 * in alphabetical order, narrowed to those matching what's typed.
 */
function fieldInput(field, value) {
  const id = `field-${field.id}`;
  const input = el("input", { id, autocomplete: "off", enterkeyhint: "next" });
  input.value = value;
  const choices = el("div", { class: "choices", role: "group", "aria-label": `${field.name} choices` });
  choices.dataset.picks = JSON.stringify(record.matchingPicks(field.id, "")); // the whole Pick list, for a Phone scanner
  function showChoices() {
    choices.replaceChildren(...record.matchingPicks(field.id, input.value).map(pick => {
      const button = el("button", { type: "button", class: "choice" }, pick);
      button.addEventListener("click", () => { input.value = pick; showChoices(); });
      return button;
    }));
  }
  input.addEventListener("input", showChoices);
  showChoices();
  return { fieldId: field.id, input, element: el("div", { class: "field-input" }, el("label", { for: id }, field.name), input, choices) };
}

// ---- Actions -------------------------------------------------------------------

/** A code read by this device's camera: for a linked computer (when this is its Phone scanner), or for this app. */
async function onRead(read) {
  if (await phones.onRead(read)) return;
  await handleRead(read);
}

/**
 * A code read by the camera, or sent by a linked Phone scanner: lent or returned at the Loans desk,
 * or one more Copy, a new Book to fill in, or not an ISBN at all.
 */
async function handleRead(read) {
  if (await loans.onRead(read)) return; // lending or returning
  if (!adding) return; // scanning was stopped while this code was being read
  const collectionId = adding.collectionId;
  const scan = record.scanIsbn(collectionId, read.raw, read.at);
  if (scan.outcome === REFUSED) {
    adding.pending = { notIsbn: read.raw };
    return render();
  }
  if (scan.outcome === NEW_BOOK) {
    adding.pending = { isbn: scan.isbn, at: read.at, alsoIn: scan.alsoIn };
    adding.copyNotice = null;
    return render();
  }
  if (!(await save())) return;
  if (adding) adding.lastBookId = scan.book.id;
  const alsoIn = scan.alsoIn.length ? ` Also in ${listOf(scan.alsoIn)}.` : "";
  adding.copyNotice = { bookId: scan.book.id, text: copyText(scan.book) + alsoIn };
  resumeScanning();
}

/** Undo the last "one more Copy" from scanning. */
async function undoCopy(collection) {
  const { bookId } = adding.copyNotice;
  const book = record.book(collection.id, bookId);
  adding.copyNotice = null;
  if (book && book.copies > 1) {
    record.setCopies(collection.id, bookId, book.copies - 1);
    if (!(await save())) return;
    adding.copyNotice = { bookId: null, text: `Undone: ${bookName(book)} is back to ${plural(book.copies - 1, "copy")}.` };
  }
  render();
}

/**
 * Look up the Books saved without signal, one at a time, quietly. report: say how it went (when
 * asked for with the button). Redraws only screens where nothing is being typed.
 */
async function lookUpMissing({ report = false } = {}) {
  if (!record) return;
  if (lookingUp) { lookAgain = true; return; }
  const waiting = record.booksAwaitingLookup();
  if (!waiting.length) return;
  if (!navigator.onLine) {
    if (report) render({ notice: "No signal right now. They'll be looked up when there is." });
    return;
  }
  lookingUp = true;
  const tally = { found: 0, notFound: 0, unreachable: 0 };
  try {
    for (const { collectionId, bookId, isbn } of waiting) {
      const result = await lookUpIsbn(isbn);
      tally[{ [FOUND]: "found", [NOT_FOUND]: "notFound" }[result.outcome] ?? "unreachable"]++;
      record.applyLookup(collectionId, bookId, isbn, result);
    }
    await store.save(record.toJSON());
  } catch (error) {
    console.error(error);
  } finally {
    lookingUp = false;
  }
  if (lookAgain) { lookAgain = false; return lookUpMissing({ report }); }
  const quietScreen = !adding && !/\/(details|book)\//.test(location.hash + "/") && !/^#(settings|export|help)/.test(location.hash);
  if (report) {
    const parts = [`Found ${plural(tally.found, "title")}`];
    if (tally.notFound) parts.push(`${tally.notFound} not found: type their titles`);
    if (tally.unreachable) parts.push(`${tally.unreachable} couldn't be reached: try again later`);
    render({ notice: parts.join("; ") + "." });
  } else if (quietScreen) {
    render();
  }
}

/**
 * Mark the Collections in an Export as exported. The marks are made on a copy and kept only once
 * stored, so a Collection never looks sent unless the phone has recorded it. how: "Shared" or "Downloaded".
 */
async function recordExport(collectionIds, now, name, how) {
  const { one, many } = record.collectionWord();
  const next = InventoryRecord.fromJSON(record.toJSON());
  next.markExported(collectionIds, now.toISOString());
  try {
    await store.save(next.toJSON());
  } catch (error) {
    console.error(error);
    return render(`${how} ${name}, but this phone couldn't record that, so these ${many} still show as `
      + "not sent. If you're not sure the file arrived, Export them again.");
  }
  record = next;
  nextNotice = `${how} ${name} with ${count(collectionIds.length, one, many)}.`;
  location.hash = "#";
}

function startTyping(collectionId, message) {
  adding = { collectionId, by: "typing", pending: { typed: true } };
  render(message);
}

function resumeScanning() {
  adding.pending = null;
  render();
  scanner.scan();
}

/** Whether reloading into a new version now would lose nothing: on the list, nothing typed, no camera. */
function isSafeToSwitch() {
  const onList = location.hash === "" || location.hash === "#";
  return onList && !adding && !document.querySelector("#collection-name")?.value && !phones?.isLinked();
}

/** Where a scan would go now, for a linked Phone scanner ("scanning into Box 1"), or null if nowhere. */
function scanTarget() {
  const desk = loans.deskTarget();
  if (desk) return desk;
  if (adding?.by !== "scan" || adding.pending) return null;
  return `scanning into ${record.collection(adding.collectionId)?.name ?? ""}`;
}

function stopAdding() {
  adding = null;
  loans?.stop();
  scanner?.stop();
}

/** Use another Inventory record instead of this one (a dataset file replacing everything): true once saved. */
async function replaceRecord(next) {
  const before = record;
  record = next;
  if (await save()) return true;
  record = before;
  return false;
}

async function save() {
  try {
    await store.save(record.toJSON());
    return true;
  } catch (error) {
    console.error(error);
    // Go back to what's stored, so the screen never shows a change the phone doesn't have.
    try { record = InventoryRecord.fromJSON(await store.load()); } catch (loadError) { console.error(loadError); }
    render("That change could not be saved on this phone. Try again; if it keeps failing, Export now.");
    return false;
  }
}

// ---- Helpers -------------------------------------------------------------------

// How each Export status reads: on a Collection row, and as a warning when deleting it (none if sent).
const EXPORT_STATUS_TEXT = {
  [NOT_EXPORTED]: {
    line: () => "Not exported yet",
    deleteWarning: one => `This ${one} has never been exported, so no copy of it exists anywhere else.`,
  },
  [EXPORTED]: {
    line: at => `Exported ${formatDateTime(at)}`,
    deleteWarning: null,
  },
  [CHANGED_SINCE_EXPORT]: {
    line: () => "Changed since export",
    deleteWarning: (one, at) => `This ${one} has changed since its last Export (${formatDateTime(at)}), `
      + "so those changes exist only on this phone.",
  },
};

/** "Not exported yet", "Exported (date)" or "Changed since export", for a Collection row. */
function exportStatusLine(collection) {
  const { status, exportedAt } = record.exportStatus(collection.id);
  return el("span", { class: status === EXPORTED ? "status" : "status unsent" }, EXPORT_STATUS_TEXT[status].line(exportedAt));
}

/** The warning for deleting a Collection whose latest contents have never left the phone, or "". */
function unsentWarning(collection) {
  const { status, exportedAt } = record.exportStatus(collection.id);
  const warning = EXPORT_STATUS_TEXT[status].deleteWarning;
  return warning ? el("strong", { class: "unsent-warning" }, " ", warning(record.collectionWord().one, exportedAt)) : "";
}

/** A Book's title for the list, or what's known while it has none. */
function bookTitle(book) {
  if (book.details.title) return book.details.title;
  if (book.lookup === LOOKUP_PENDING) return "Not looked up yet";
  return "Title not found: tap to type it";
}
const bookName = book => book.details.title || `ISBN ${book.isbn}`;
const copyText = book => `${bookName(book)}: now ${plural(book.copies, "copy")}.`;
const copiesIn = collection => collection.books.reduce((total, b) => total + b.copies, 0);
const bookCount = collection => `${plural(collection.books.length, "Book")} · ${plural(copiesIn(collection), "copy")}`;
/** "1 Box", "3 Boxes": a count with the Purpose's word. */
const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const listOf = names => new Intl.ListFormat("en", { type: "conjunction" }).format(names);
const collectionLink = collection => `#c/${encodeURIComponent(collection.id)}`;
const bookLink = (collection, book) => `${collectionLink(collection)}/book/${encodeURIComponent(book.id)}`;
const DATE = { year: "numeric", month: "short", day: "numeric" };
const formatDate = iso => new Date(iso).toLocaleDateString(undefined, DATE);
const formatDateTime = iso => new Date(iso).toLocaleString(undefined, { ...DATE, hour: "numeric", minute: "2-digit" });
