// The Settings file: the Purpose, Fields and Pick lists saved as JSON and loaded on another phone.
import { test } from "node:test";
import assert from "node:assert/strict";
import { InventoryRecord } from "../../src/inventory-record.js";
import { settingsFileText, readSettingsFile, settingsFileName } from "../../src/settings-file.js";

function phoneWithSettings() {
  const record = new InventoryRecord();
  record.setPurpose("sale");
  const condition = record.fields()[0].id;
  record.addField("Shelf mark");
  const { collection } = record.createCollection("Box 1", "2026-11-30T17:00:00.000Z");
  record.addBook(collection.id, { isbn: "9781416936473", details: { title: "Hatchet" }, values: { [condition]: "Good" } },
    "2026-11-30T17:05:00.000Z");
  return record;
}

test("a Settings file loaded on another phone gives it the same Purpose, Fields and Pick lists", () => {
  const text = settingsFileText(phoneWithSettings());
  const otherPhone = new InventoryRecord();
  assert.equal(otherPhone.mergeSettings(readSettingsFile(text)).outcome, "done");
  assert.deepEqual(otherPhone.settings(), {
    purpose: "sale",
    fields: [
      { name: "Condition", picks: ["Good"] }, { name: "Price", picks: [] }, { name: "Category", picks: [] },
      { name: "Shelf mark", picks: [] },
    ],
    loanDays: 14,
  });
});

test("a Settings file holds no Collections or Books", () => {
  const text = settingsFileText(phoneWithSettings());
  assert.doesNotMatch(text, /Box 1|Hatchet|9781416936473|collections/i);
});

test("a file that isn't a shelfit Settings file is turned away with a reason", () => {
  for (const text of ["not json at all", JSON.stringify({ fields: [] }), JSON.stringify({ app: "scanit", kind: "settings", fields: [] })]) {
    const result = new InventoryRecord().mergeSettings(readSettingsFile(text));
    assert.equal(result.outcome, "refused", text);
    assert.match(result.reason, /isn't a shelfit Settings file/);
  }
});

test("the Settings file is named with the local date", () => {
  assert.equal(settingsFileName(new Date(2026, 10, 30, 23, 30)), "shelfit-settings-2026-11-30.json");
});
