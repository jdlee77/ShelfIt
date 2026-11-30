// The Settings screen: the Purpose, the shared Fields, their Pick lists, and the Settings file.
// Every rule is the Inventory record's; this only draws and asks.
import { REFUSED } from "./inventory-record.js";
import { PURPOSES, purposeById } from "./purposes.js";
import { settingsFileText, readSettingsFile, settingsFileName, SETTINGS_TYPE } from "./settings-file.js";
import { downloadFile } from "./files.js";
import { el, messageLine, plural } from "./dom.js";
import { madeBy } from "./tour.js";

/** ctx: { record, save, render, message, phoneSection, datasetSection } from the app shell. */
export function settingsScreen({ record, save, render, message, phoneSection = [], datasetSection = [] }) {
  const fields = record.fields();

  /** Apply a change, save it, and redraw (with the refusal reason if the record refused it). */
  async function change(result, notice) {
    if (result.outcome === REFUSED) return render(result.reason);
    if (await save()) render(notice && { notice });
  }

  const fieldList = fields.length
    ? el("ol", { class: "fields" }, ...fields.map((field, i) => fieldRow(field, i)))
    : el("p", { class: "empty" }, "No Fields yet. Add one, such as Condition or Price, to record it for every Book.");

  function fieldRow(field, index) {
    const button = (label, ariaLabel, onClick, disabled = false) => {
      const b = el("button", { type: "button", class: "secondary small-button", "aria-label": ariaLabel }, label);
      b.disabled = disabled;
      b.addEventListener("click", onClick);
      return b;
    };
    const picks = field.picks.length
      ? el("ul", { class: "picks" }, ...field.picks.map(value => el("li", {},
        el("span", { class: "pick" }, value),
        button("Rename", `Rename ${value} in ${field.name}`, () => {
          const newValue = prompt(`Rename "${value}" to:`, value);
          if (newValue !== null) change(record.renamePick(field.id, value, newValue));
        }),
        button("Remove", `Remove ${value} from ${field.name}`, () => change(record.removePick(field.id, value))))))
      : el("p", { class: "small" }, "Empty. Values entered on the Book form are added here.");

    return el("li", { class: "field-row" },
      el("div", { class: "field-head" },
        el("span", { class: "name" }, field.name),
        el("span", { class: "actions" },
          button("↑", `Move ${field.name} up`, () => change(record.moveField(field.id, index - 1)), index === 0),
          button("↓", `Move ${field.name} down`, () => change(record.moveField(field.id, index + 1)), index === fields.length - 1),
          button("Rename", `Rename ${field.name}`, () => {
            const name = prompt(`Rename the Field "${field.name}" to:`, field.name);
            if (name !== null) change(record.renameField(field.id, name));
          }),
          button("Remove", `Remove ${field.name}`, () => {
            if (confirm(`Remove the Field "${field.name}"? Its values will no longer appear in Books or Exports.`)) {
              change(record.removeField(field.id), `Removed the Field ${field.name}.`);
            }
          }))),
      el("details", {}, el("summary", {}, `${field.name} Pick list (${plural(field.picks.length, "value")})`), picks));
  }

  const newField = el("input", { id: "new-field", autocomplete: "off", enterkeyhint: "done" });
  const addForm = el("form", { class: "add" },
    el("label", { for: "new-field" }, "New Field"),
    el("div", { class: "row" }, newField, el("button", { type: "submit" }, "Add Field")));
  addForm.addEventListener("submit", event => { event.preventDefault(); change(record.addField(newField.value)); });

  const saveFile = el("button", { type: "button", class: "secondary" }, "Save Settings file");
  saveFile.addEventListener("click", () =>
    downloadFile(settingsFileText(record), settingsFileName(new Date()), SETTINGS_TYPE));
  const loadInput = el("input", { type: "file", accept: ".json,application/json" });
  loadInput.addEventListener("change", async () => {
    const file = loadInput.files[0];
    loadInput.value = "";
    if (!file) return;
    const result = record.mergeSettings(readSettingsFile(await file.text()));
    const added = result.added && `Settings loaded: added ${plural(result.added.fields, "Field")} `
      + `and ${plural(result.added.values, "Pick list value")}.`;
    change(result, added);
  });

  // The Purpose: changing it changes the word for a Collection and adds missing starter Fields.
  const purposePicker = el("select", { id: "purpose" },
    ...PURPOSES.map(p => Object.assign(el("option", { value: p.id }, p.name), { selected: p.id === record.purpose() })));
  purposePicker.addEventListener("change", () => {
    const result = record.setPurpose(purposePicker.value);
    const chosen = purposeById(purposePicker.value);
    change(result, result.addedFields
      ? `Purpose set to ${chosen.name}: added ${plural(result.addedFields, "Field")}.`
      : `Purpose set to ${chosen.name}.`);
  });

  // Loans: on or off (refused off while Copies are out), and the default loan period.
  const loansSwitch = el("input", { type: "checkbox", id: "loans-on" });
  loansSwitch.checked = record.loansOn();
  loansSwitch.addEventListener("change", () =>
    change(record.setLoansOn(loansSwitch.checked), loansSwitch.checked ? "Loans are on." : "Loans are off."));
  const loanDays = el("input", { type: "number", id: "loan-days", min: "1", max: "365", inputmode: "numeric" });
  loanDays.value = String(record.loanDays());
  loanDays.addEventListener("change", () => {
    const days = Number(loanDays.value);
    change(record.setLoanDays(days), `Loans are now due back after ${days} ${days === 1 ? "day" : "days"}.`);
  });

  const { one, many } = record.collectionWord();
  return [
    el("a", { href: "#", class: "back" }, `All ${many}`),
    el("h1", {}, "Settings"),
    messageLine(message),
    el("h2", {}, "Purpose"),
    el("label", { for: "purpose" }, "What are you using shelfit for?"),
    purposePicker,
    el("p", { class: "small" }, `It sets what a group of Books is called (now ${one}) and adds that Purpose's starter Fields. `
      + "Changing it never removes Fields or touches the Books already counted."),
    el("h2", {}, "Loans"),
    el("label", { class: "switch", for: "loans-on" }, loansSwitch, " Lend books to Borrowers"),
    el("label", { for: "loan-days" }, "Default loan period (days)"),
    loanDays,
    el("p", { class: "small" }, "Each Loan is due back this many days after it's lent; you can change any Loan's date. "
      + "Loans stay on while any books are out."),
    el("h2", {}, "Fields"),
    el("p", { class: "small" }, "Every Book has these Fields, after its Title, Author, Publisher and Year. The Book form "
      + `and the Export show them in this order. Adding, renaming, moving or removing a Field changes every ${one}'s sheet, `
      + `so exported ${many} will show "Changed since export".`),
    fieldList,
    addForm,
    ...phoneSection,
    el("h2", {}, "Settings file"),
    el("p", { class: "small" },
      "Save your Purpose, Fields, Pick lists and Loans settings to a file, to keep a copy or load them on another phone. "
      + `Loading adds what's missing and never removes anything. ${many}, Books, Borrowers and Loans are not part of it.`),
    el("div", { class: "file-actions" }, saveFile, el("label", { class: "file-button" }, "Load Settings file", loadInput)),
    ...datasetSection,
    madeBy(),
    versionLine(),
  ];
}

/**
 * "Version ad48ee38b0bf": the fingerprint of the copy of the app this phone is running (from the
 * saved app-files.js), so you can tell when an update has arrived.
 */
function versionLine() {
  const line = el("p", { class: "version" });
  fetch("app-files.js")
    .then(response => response.text())
    .then(text => { line.textContent = `Version ${text.match(/APP_VERSION = "(\w+)"/)?.[1] ?? "unknown"}`; })
    .catch(() => {});
  return line;
}
