// The Dataset file on screen: Save dataset file (in Settings and on the Export screen) and Load
// dataset file (in Settings), which shows what's in the file and asks whether to add it to this
// device's Collections or replace them. Every rule is the Inventory record's (checkDataset, addDataset).
import { InventoryRecord, REFUSED, NOT_EXPORTED, CHANGED_SINCE_EXPORT } from "./inventory-record.js";
import { datasetFileText, readDatasetFile, datasetFileName, DATASET_TYPE } from "./dataset-file.js";
import { shareOrDownload, downloadFile, SHARED, DOWNLOADED, SHARE_FAILED } from "./files.js";
import { el, plural, question } from "./dom.js";

const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/**
 * "Save dataset file": everything (Collections, Books, Fields, Pick lists, Borrowers, Loans) as one
 * compact .json file, through the Share menu on a phone, or downloaded. Returns the button and a
 * slot for its questions. ctx: { record() (the current Inventory record), render(message) }
 */
export function saveDatasetButton(ctx) {
  const button = el("button", { type: "button", class: "secondary" }, "Save dataset file");
  const slot = el("div", { class: "problem-slot" });
  let sharing = false; // while the Share menu is open, another tap would make a second file
  button.addEventListener("click", async () => {
    if (sharing) return;
    const now = new Date();
    const name = datasetFileName(now);
    const text = datasetFileText(ctx.record(), now);
    slot.replaceChildren();
    sharing = true;
    const outcome = await shareOrDownload(text, name, DATASET_TYPE);
    sharing = false;
    if (outcome === SHARED) return ctx.render({ notice: `Shared ${name}.` });
    if (outcome === DOWNLOADED) return ctx.render({ notice: `Saved ${name} to your downloads.` });
    if (outcome === SHARE_FAILED) {
      slot.replaceChildren(question({
        text: "Share couldn't send the file. Download it instead?", yes: "Download instead", no: "Cancel",
        onYes: () => { downloadFile(text, name, DATASET_TYPE); ctx.render({ notice: `Saved ${name} to your downloads.` }); },
        onNo: () => slot.replaceChildren(),
      }).element);
    }
  });
  return [button, slot];
}

/**
 * The Dataset file section of Settings.
 * ctx: { record(), save(), render(message), replace(record) (use this record instead; resolves to
 * true once saved) }
 */
export function datasetSection(ctx) {
  const [saveButton, saveSlot] = saveDatasetButton(ctx);
  const loadInput = el("input", { type: "file", accept: ".json,application/json" });
  const slot = el("div", { class: "problem-slot" });

  loadInput.addEventListener("change", async () => {
    const file = loadInput.files[0];
    loadInput.value = "";
    if (!file) return;
    const loaded = readDatasetFile(await file.text());
    if (!loaded) return ctx.render("That isn't a shelfit dataset file. Choose a file saved with Save dataset file.");
    const check = InventoryRecord.checkDataset(loaded.data);
    if (check.outcome === REFUSED) return ctx.render(check.reason);
    askAddOrReplace(loaded, check);
  });

  /** Say what's in the file, then Add to mine, Replace mine or Cancel. */
  function askAddOrReplace({ data, savedAt }, { collections, books, copies, loans }) {
    const { one, many } = ctx.record().collectionWord();
    const mine = ctx.record().collections();
    const saved = savedAt ? `, saved ${new Date(savedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}` : "";
    const add = el("button", { type: "button" }, "Add to mine");
    const replace = el("button", { type: "button", class: "secondary" }, "Replace mine");
    const cancel = el("button", { type: "button", class: "secondary" }, "Cancel");
    const box = el("div", { class: "problem", role: "alertdialog", "aria-label": "Load dataset file" },
      el("p", {}, el("strong", {}, `This file has ${count(collections, one, many)} with ${plural(books, "Book")} `
        + `(${plural(copies, "copy")})${loans ? ` and ${plural(loans, "Loan")}` : ""}${saved}.`)),
      el("p", { class: "small" }, `Add to mine puts them alongside your ${many}, with their Borrowers and Loans, and keeps `
        + `everything here. Replace mine deletes your ${many}, Borrowers and Loans from this device and puts the file's in their place.`),
      el("div", { class: "row" }, add, replace, cancel));
    slot.replaceChildren(box);
    add.focus();
    cancel.addEventListener("click", () => slot.replaceChildren());
    add.addEventListener("click", async () => {
      const result = ctx.record().addDataset(data);
      if (result.outcome === REFUSED) return ctx.render(result.reason);
      if (await ctx.save()) ctx.render({ notice: `Added ${count(result.collections, one, many)} with ${plural(result.books, "Book")} from the dataset file.` });
    });
    replace.addEventListener("click", () => {
      const myLoans = ctx.record().allLoans(new Date().toISOString()).length;
      if (!mine.length && !myLoans) return replaceWith(data, collections, one, many);
      // Say exactly what would be lost, and what has never left this device.
      const unsent = mine.filter(c => [NOT_EXPORTED, CHANGED_SINCE_EXPORT].includes(ctx.record().exportStatus(c.id).status)).length;
      const sure = question({
        label: `Replace your ${many}?`,
        text: [el("strong", {}, "Are you sure? "), `This deletes your ${count(mine.length, one, many)} `
          + `(${plural(mine.reduce((n, c) => n + c.books.length, 0), "Book")})${myLoans ? ` and ${plural(myLoans, "Loan")}` : ""} from this device, `
          + "and your Purpose, Fields and Borrowers are replaced by the file's.",
        unsent ? el("strong", { class: "unsent-warning" }, ` ${count(unsent, one, many)} ${unsent === 1 ? "hasn't" : "haven't"} been exported since `
          + `${unsent === 1 ? "it" : "they"} last changed, so ${unsent === 1 ? "it exists" : "they exist"} only here.`) : ""],
        yes: "Yes, replace mine", no: "Keep mine",
        onYes: () => replaceWith(data, collections, one, many),
        onNo: () => slot.replaceChildren(),
      });
      sure.yesButton.classList.add("danger");
      slot.replaceChildren(sure.element);
      sure.noButton.focus();
    });
  }

  async function replaceWith(data, collections, one, many) {
    const next = InventoryRecord.fromJSON(data);
    const word = next.purpose() ? next.collectionWord() : { one, many };
    if (await ctx.replace(next)) ctx.render({ notice: `Replaced with the dataset file: ${count(collections, word.one, word.many)}.` });
  }

  return [
    el("h2", {}, "Dataset file"),
    el("p", { class: "small" }, "Save everything (Books, Fields and Pick lists, Borrowers and Loans) as one small .json file, "
      + "to share with someone or move to another device. Loading one asks whether to add it to yours or replace yours."),
    el("div", { class: "file-actions" }, saveButton, el("label", { class: "file-button" }, "Load dataset file", loadInput)),
    saveSlot, slot,
  ];
}
