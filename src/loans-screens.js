// The Loans screens: the books out and the Borrowers, lending (choose a Borrower, then scan),
// returning (scan), and each Borrower's details and history. Every rule is the Inventory
// record's; this only draws and asks. The app shell passes in what it shares (ctx).
import { REFUSED, ADDED, LENT, RETURNED, NOT_IN_INVENTORY, CHOOSE_COLLECTION, CHOOSE_LOAN } from "./inventory-record.js";
import { el, messageLine, plural } from "./dom.js";

/**
 * ctx: { record() (the current Inventory record), save(), render(message), scanner, lookUpMissing(),
 * leaveWith(notice, hash), askBeforeDeleting(options), formatDate(iso), useMyPhoneButton() and formArea(...children)
 * (from the Phone scanner) }.
 * Returns { screenFor(hash, message), onRead(read), stop(), bookPanel(collection, book), mainScreenLine(), deskTarget() }.
 */
export function loanScreens(ctx) {
  // The lending or returning desk while it's open: { mode: "lend" | "return", borrowerId, pending, notice }.
  // pending: a choice to make before scanning on; notice: the last "Lent ..." / "Returned ..." with its Undo.
  let desk = null;
  const now = () => new Date().toISOString();
  const word = () => ctx.record().collectionWord();

  /** The screen for this address, or null if it isn't a Loans address. */
  function screenFor(hash, message) {
    if (hash === "#loans") return loansScreen(message);
    if (hash === "#lend") return chooseBorrowerScreen(message);
    const lendTo = hash.match(/^#lend\/([^/]+)$/)?.[1];
    if (lendTo) {
      const borrower = ctx.record().borrower(decodeURIComponent(lendTo));
      return borrower ? deskScreen("lend", borrower) : loansScreen(message);
    }
    if (hash === "#return") return deskScreen("return");
    const borrowerId = hash.match(/^#borrower\/([^/]+)$/)?.[1];
    if (borrowerId) {
      const borrower = ctx.record().borrower(decodeURIComponent(borrowerId));
      return borrower ? borrowerScreen(borrower, message) : loansScreen(message);
    }
    return null;
  }

  // ---- The Loans screen ----------------------------------------------------------

  function loansScreen(message) {
    const record = ctx.record();
    const loans = record.currentLoans(now());
    const borrowers = record.borrowers();
    const { out, overdue } = record.loanCounts(now());

    const name = el("input", { id: "new-borrower", autocomplete: "off", enterkeyhint: "done" });
    const addForm = el("form", { class: "add" },
      el("label", { for: "new-borrower" }, "New Borrower"),
      el("div", { class: "row" }, name, el("button", { type: "submit" }, "Add")));
    addForm.addEventListener("submit", async event => {
      event.preventDefault();
      const result = record.addBorrower({ name: name.value });
      if (result.outcome === REFUSED) return ctx.render(result.reason);
      if (await ctx.save()) ctx.leaveWith(null, borrowerLink(result.borrower));
    });

    return [
      el("a", { href: "#", class: "back" }, `All ${word().many}`),
      el("h1", {}, "Loans"),
      el("p", { class: "meta" }, out ? `${out} on loan${overdue ? ` · ${overdue} overdue` : ""}` : "Nothing on loan."),
      messageLine(message),
      el("div", { class: "desk-buttons" },
        el("a", { href: "#lend", class: "button" }, "Lend"),
        el("a", { href: "#return", class: "button secondary" }, "Return")),
      el("h2", {}, "On loan"),
      loans.length ? el("ul", { class: "loans" }, ...loans.map(loan => loanRow(loan, { borrowerLink: true })))
        : el("p", { class: "empty" }, "No books are out."),
      el("h2", {}, "Borrowers"),
      borrowers.length
        ? el("ul", { class: "kits" }, ...borrowers.map(b => el("li", {},
          el("a", { href: borrowerLink(b) },
            el("span", { class: "name" }, b.name),
            el("span", { class: "count" }, b.out ? `${b.out} out` : "nothing out"),
            b.note ? el("span", { class: "status" }, b.note) : ""))))
        : el("p", { class: "empty" }, "No Borrowers yet. Add one, or add them as you lend."),
      addForm,
    ];
  }

  /** A Loan still out: the book, who has it, when it's due, and Return (plus reminders when overdue). */
  function loanRow(loan, { borrowerLink: linkBorrower = false, dueEditable = false } = {}) {
    const returnButton = el("button", { type: "button", class: "secondary small-button" }, "Return");
    returnButton.addEventListener("click", async () => {
      ctx.record().returnLoan(loan.id, now());
      if (await ctx.save()) ctx.render({ notice: `Returned ${title(loan)} from ${loan.borrowerName}.` });
    });
    const who = linkBorrower ? el("a", { href: `#borrower/${encodeURIComponent(loan.borrowerId)}` }, loan.borrowerName) : "";
    const due = el("span", { class: loan.overdue ? "status unsent" : "status" },
      loan.overdue ? `Overdue since ${ctx.formatDate(loan.dueAt)}` : `Due ${ctx.formatDate(loan.dueAt)}`);
    let dueInput = "";
    if (dueEditable) {
      const id = `due-${loan.id}`;
      const input = el("input", { type: "date", id, value: dateValue(loan.dueAt) });
      input.addEventListener("change", async () => {
        if (!input.value) return;
        const [y, m, d] = input.value.split("-").map(Number);
        const result = ctx.record().setDueDate(loan.id, new Date(y, m - 1, d, 23, 59).toISOString());
        if (result.outcome === REFUSED) return ctx.render(result.reason);
        if (await ctx.save()) ctx.render({ notice: `${title(loan)} is now due ${ctx.formatDate(new Date(y, m - 1, d).toISOString())}.` });
      });
      dueInput = el("label", { class: "due-date", for: id }, "Due ", input);
    }
    return el("li", { class: "loan" },
      el("span", { class: "title" }, title(loan)),
      el("span", { class: "who" }, who, who ? " · " : "", loan.collectionName),
      due, dueInput,
      el("span", { class: "actions" }, returnButton, ...(loan.overdue ? reminderLinks(loan) : [])));
  }

  /** "Send a reminder" by text or email, when the Borrower has a phone number or email. */
  function reminderLinks(loan) {
    const borrower = ctx.record().borrower(loan.borrowerId);
    if (!borrower) return [];
    const message = `Hi ${borrower.name}, just a reminder that ${title(loan)} was due back on ${ctx.formatDate(loan.dueAt)}. Thanks!`;
    const links = [];
    if (borrower.phone) {
      links.push(el("a", { class: "button secondary small-button", href: `sms:${borrower.phone.replace(/[^\d+]/g, "")}?&body=${encodeURIComponent(message)}` },
        "Send a reminder by text"));
    }
    if (borrower.email) {
      links.push(el("a", { class: "button secondary small-button",
        href: `mailto:${borrower.email}?subject=${encodeURIComponent(`Due back: ${title(loan)}`)}&body=${encodeURIComponent(message)}` },
      "Send a reminder by email"));
    }
    return links;
  }

  // ---- Lending: choose a Borrower ---------------------------------------------------

  function chooseBorrowerScreen(message) {
    const record = ctx.record();
    const name = el("input", { id: "new-borrower", autocomplete: "off", enterkeyhint: "go" });
    const addForm = el("form", { class: "add" },
      el("label", { for: "new-borrower" }, "Someone new"),
      el("div", { class: "row" }, name, el("button", { type: "submit" }, "Add and lend")));
    addForm.addEventListener("submit", async event => {
      event.preventDefault();
      const result = record.addBorrower({ name: name.value });
      if (result.outcome === REFUSED) return ctx.render(result.reason);
      if (await ctx.save()) ctx.leaveWith(null, `#lend/${encodeURIComponent(result.borrower.id)}`);
    });
    const borrowers = record.borrowers();
    return [
      el("a", { href: "#loans", class: "back" }, "Loans"),
      el("h1", {}, "Lend to…"),
      messageLine(message),
      borrowers.length ? el("ul", { class: "purposes" }, ...borrowers.map(b => el("li", {},
        el("a", { href: `#lend/${encodeURIComponent(b.id)}`, class: "purpose-choice" },
          el("span", { class: "name" }, b.name),
          el("span", { class: "small" }, [b.note, b.out ? `${b.out} out` : ""].filter(Boolean).join(" · ") || "nothing out")))))
        : "",
      addForm,
    ];
  }

  // ---- The desk: scanning books out or back in -----------------------------------------

  function deskScreen(mode, borrower) {
    const fresh = desk?.mode !== mode || desk?.borrowerId !== borrower?.id;
    if (fresh) {
      desk = { mode, borrowerId: borrower?.id, pending: null, notice: null };
      queueMicrotask(() => { if (desk && !desk.pending) ctx.scanner.scan(); });
    }
    const typed = el("input", { id: "desk-isbn", inputmode: "numeric", autocomplete: "off", enterkeyhint: "go" });
    const typedForm = el("form", { class: "add" },
      el("label", { for: "desk-isbn" }, "Or type the ISBN"),
      el("div", { class: "row" }, typed, el("button", { type: "submit" }, mode === "lend" ? "Lend" : "Return")));
    typedForm.addEventListener("submit", event => { event.preventDefault(); handle(typed.value); });

    return [
      el("a", { href: mode === "lend" ? "#lend" : "#loans", class: "back" }, mode === "lend" ? "Choose someone else" : "Loans"),
      el("h1", {}, mode === "lend" ? `Lend to ${borrower.name}` : "Return books"),
      el("p", { class: "meta" }, mode === "lend" ? `Scan each book ${borrower.name} is taking.` : "Scan each book coming back."),
      deskNotice(),
      desk.pending ? ctx.formArea(choicePanel()) : "",
      desk.pending ? "" : ctx.scanner.element,
      desk.pending ? "" : ctx.useMyPhoneButton(),
      desk.pending ? "" : typedForm,
      el("a", { href: "#loans", class: "button wide" }, "Done"),
    ];
  }

  function deskNotice() {
    const notice = desk.notice;
    if (!notice) return "";
    if (notice.error) return el("p", { role: "alert", class: "error" }, notice.text);
    const undo = notice.undo && el("button", { type: "button", class: "secondary small-button" }, "Undo");
    undo && undo.addEventListener("click", async () => {
      notice.undo();
      if (!(await ctx.save())) return;
      desk.notice = { text: "Undone." };
      ctx.render();
    });
    return el("div", { role: "status", class: "notice copy-notice" }, el("span", {}, notice.text), undo || "");
  }

  /** A read code at the desk. */
  async function onRead(read) {
    if (!desk) return false;
    await handle(read.raw);
    return true;
  }

  async function handle(text) {
    const record = ctx.record();
    if (desk.mode === "lend") {
      const result = record.lend(desk.borrowerId, text, now());
      if (result.outcome === LENT) return lent(result.loan);
      if (result.outcome === NOT_IN_INVENTORY) desk.pending = { kind: "add", isbn: result.isbn };
      if (result.outcome === CHOOSE_COLLECTION) desk.pending = { kind: "collection", options: result.options };
      if (result.outcome === REFUSED) desk.notice = { error: true, text: result.reason };
    } else {
      const result = record.returnIsbn(text, now());
      if (result.outcome === RETURNED) return returned(result.loan);
      if (result.outcome === CHOOSE_LOAN) desk.pending = { kind: "loan", loans: result.loans };
      if (result.outcome === REFUSED) desk.notice = { error: true, text: result.reason };
    }
    ctx.render();
    if (!desk.pending) ctx.scanner.scan();
  }

  async function lent(loan) {
    if (!(await ctx.save())) return;
    desk.pending = null;
    desk.notice = { text: `Lent ${title(loan)} to ${loan.borrowerName} · due ${ctx.formatDate(loan.dueAt)}.`,
      undo: () => ctx.record().undoLend(loan.id) };
    ctx.render();
    ctx.scanner.scan();
  }

  async function returned(loan) {
    if (!(await ctx.save())) return;
    desk.pending = null;
    desk.notice = { text: `Returned ${title(loan)} from ${loan.borrowerName}.`, undo: () => ctx.record().undoReturn(loan.id) };
    ctx.render();
    ctx.scanner.scan();
  }

  /** A choice the desk needs before scanning on: which Collection, whose copy, or add the book. */
  function choicePanel() {
    const record = ctx.record();
    const pending = desk.pending;
    const cancel = el("button", { type: "button", class: "secondary" }, "Cancel");
    cancel.addEventListener("click", () => { desk.pending = null; ctx.render(); ctx.scanner.scan(); });
    const button = (label, onClick) => {
      const b = el("button", { type: "button" }, label);
      b.addEventListener("click", onClick);
      return b;
    };

    if (pending.kind === "collection") {
      return el("div", { class: "problem", role: "alert" },
        el("p", {}, `That book has copies in more than one ${word().one}. Which one is it from?`),
        el("div", { class: "row" }, ...pending.options.map(o =>
          button(o.name, () => lentOrRefused(record.lendBook(o.collectionId, o.bookId, desk.borrowerId, now())))), cancel));
    }
    if (pending.kind === "loan") {
      return el("div", { class: "problem", role: "alert" },
        el("p", {}, `More than one person has a copy of ${title(pending.loans[0])}. Whose is this?`),
        el("div", { class: "row" }, ...pending.loans.map(l => button(`${l.borrowerName} (due ${ctx.formatDate(l.dueAt)})`, async () => {
          const result = record.returnLoan(l.id, now());
          if (result.outcome === RETURNED) returned(result.loan);
        })), cancel));
    }
    // Not in the inventory: add it to a Collection (with 1 copy), then lend it.
    const collections = record.collections();
    if (!collections.length) {
      return el("div", { class: "problem", role: "alert" },
        el("p", {}, `ISBN ${pending.isbn} isn't in your inventory, and there's no ${word().one} to add it to yet. `
          + `Create a ${word().one} first, from the main screen.`),
        el("div", { class: "row" }, cancel));
    }
    const picker = el("select", { id: "add-to" }, ...collections.map(c => el("option", { value: c.id }, c.name)));
    return el("div", { class: "problem", role: "alert" },
      el("p", {}, `ISBN ${pending.isbn} isn't in your inventory. Add it and lend it?`),
      el("label", { for: "add-to" }, `Add it to`), picker,
      el("div", { class: "row" }, button("Add it and lend it", () => {
        const added = record.addBook(picker.value, { isbn: pending.isbn }, now());
        if (added.outcome !== ADDED) { desk.notice = { error: true, text: added.reason }; desk.pending = null; return ctx.render(); }
        lentOrRefused(record.lendBook(picker.value, added.book.id, desk.borrowerId, now()));
        ctx.lookUpMissing(); // fill in its title when there's signal
      }), cancel));
  }

  function lentOrRefused(result) {
    if (result.outcome === LENT) return lent(result.loan);
    desk.pending = null;
    desk.notice = { error: true, text: result.reason };
    ctx.render();
    ctx.scanner.scan();
  }

  // ---- A Borrower ---------------------------------------------------------------------

  function borrowerScreen(borrower, message) {
    const record = ctx.record();
    const input = (key, label, attrs = {}) => {
      const id = `borrower-${key}`;
      const box = el("input", { id, autocomplete: "off", ...attrs });
      box.value = borrower[key] ?? "";
      return { box, element: el("div", { class: "field-input" }, el("label", { for: id }, label), box) };
    };
    const fields = { name: input("name", "Name"), phone: input("phone", "Phone", { type: "tel" }),
      email: input("email", "Email", { type: "email" }), note: input("note", "Note") };
    const form = el("form", { class: "stack-form" },
      ...Object.values(fields).map(f => f.element),
      el("p", { class: "small" }, "Phone and email are optional, for overdue reminders. They stay on this phone and aren't in the Export."),
      el("div", { class: "buttons" }, el("button", { type: "submit" }, "Save changes")));
    form.addEventListener("submit", async event => {
      event.preventDefault();
      const result = record.editBorrower(borrower.id, Object.fromEntries(Object.entries(fields).map(([k, f]) => [k, f.box.value])));
      if (result.outcome === REFUSED) return ctx.render(result.reason);
      if (await ctx.save()) ctx.render({ notice: "Saved." });
    });

    const loans = record.borrowerLoans(borrower.id, now());
    const out = loans.filter(l => !l.returnedAt);
    const past = loans.filter(l => l.returnedAt);
    const deleteBorrower = ctx.askBeforeDeleting({
      button: "Delete Borrower",
      text: `This deletes ${borrower.name} from your Borrowers. Their past Loans stay in the history under their name.`,
      yes: `Yes, delete ${borrower.name}`,
      async onYes() {
        const result = record.deleteBorrower(borrower.id);
        if (result.outcome === REFUSED) return ctx.render(result.reason);
        if (await ctx.save()) ctx.leaveWith(`Deleted ${borrower.name}.`, "#loans");
      },
    });

    return [
      el("a", { href: "#loans", class: "back" }, "Loans"),
      el("h1", {}, borrower.name),
      messageLine(message),
      el("a", { href: `#lend/${encodeURIComponent(borrower.id)}`, class: "button wide" }, `Lend books to ${borrower.name}`),
      el("h2", {}, `Has now (${out.length})`),
      out.length ? el("ul", { class: "loans" }, ...out.map(l => loanRow(l, { dueEditable: true })))
        : el("p", { class: "empty" }, "Nothing out."),
      el("h2", {}, "History"),
      past.length ? historyList(past, l => title(l)) : el("p", { class: "empty" }, "Nothing returned yet."),
      el("h2", {}, "Details"),
      form,
      el("h2", {}, "Delete"),
      ...deleteBorrower,
    ];
  }

  function historyList(loans, label) {
    return el("ul", { class: "history" }, ...loans.map(l => el("li", {},
      el("span", { class: "title" }, label(l)),
      el("span", { class: "status" }, `${ctx.formatDate(l.lentAt)} – ${ctx.formatDate(l.returnedAt)}`))));
  }

  // ---- On a Book's screen, and on the main screen ------------------------------------------

  /** On a Book's screen: copies in and out, Lend a copy, and the Book's Loan history. */
  function bookPanel(collection, book) {
    const record = ctx.record();
    const onLoan = record.onLoan(collection.id, book.id);
    const loans = record.bookLoans(collection.id, book.id, now());
    const parts = [el("h2", {}, "Loans"),
      el("p", { class: "meta copies-line" }, `${plural(book.copies, "copy")} · ${onLoan} on loan · ${book.copies - onLoan} in`)];
    const out = loans.filter(l => !l.returnedAt);
    if (out.length) parts.push(el("ul", { class: "loans" }, ...out.map(l => loanRow(l, { borrowerLink: true }))));

    if (onLoan < book.copies) {
      const borrowers = record.borrowers();
      const picker = el("select", { id: "lend-to" },
        el("option", { value: "" }, "Someone new…"), ...borrowers.map(b => el("option", { value: b.id }, b.name)));
      if (borrowers.length) picker.value = borrowers[0].id;
      const newName = el("input", { id: "lend-new-name", autocomplete: "off", placeholder: "Their name" });
      const showName = () => { newName.hidden = picker.value !== ""; };
      picker.addEventListener("change", showName);
      showName();
      const lendButton = el("button", { type: "button" }, "Lend a copy");
      lendButton.addEventListener("click", async () => {
        let borrowerId = picker.value;
        if (!borrowerId) {
          const added = record.addBorrower({ name: newName.value });
          if (added.outcome === REFUSED) return ctx.render(added.reason);
          borrowerId = added.borrower.id;
        }
        const result = record.lendBook(collection.id, book.id, borrowerId, now());
        if (result.outcome === REFUSED) return ctx.render(result.reason);
        if (await ctx.save()) ctx.render({ notice: `Lent ${title(result.loan)} to ${result.loan.borrowerName} · due ${ctx.formatDate(result.loan.dueAt)}.` });
      });
      parts.push(el("div", { class: "stack-form lend-copy" }, el("label", { for: "lend-to" }, "Lend a copy to"), picker, newName, lendButton));
    }
    const past = loans.filter(l => l.returnedAt);
    if (past.length) parts.push(el("h3", {}, "History"), historyList(past, l => l.borrowerName));
    return parts;
  }

  /** On the main screen: "5 on loan · 2 overdue", linking to the Loans screen (or "" if nothing's out). */
  function mainScreenLine() {
    const { out, overdue } = ctx.record().loanCounts(now());
    if (!out) return "";
    return el("p", { class: overdue ? "note reminder" : "meta" },
      el("a", { href: "#loans" }, `${out} on loan${overdue ? ` · ${overdue} overdue` : ""}`));
  }

  function stop() {
    desk = null;
  }

  /** What the desk is doing, for a linked Phone scanner ("lending to Sam"), or null if it isn't ready for a scan. */
  function deskTarget() {
    if (!desk || desk.pending) return null;
    if (desk.mode === "return") return "returning books";
    return `lending to ${ctx.record().borrower(desk.borrowerId)?.name ?? "someone"}`;
  }

  return { screenFor, onRead, stop, bookPanel, mainScreenLine, deskTarget };
}

const title = loan => loan.title || `ISBN ${loan.isbn}`;
const borrowerLink = borrower => `#borrower/${encodeURIComponent(borrower.id)}`;
/** An ISO date and time as the local YYYY-MM-DD a date box shows. */
function dateValue(iso) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
