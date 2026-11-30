// Purposes: what shelfit is being used for. Each one sets the word shown for a Collection and the
// starter Fields it adds. Chosen during onboarding and changeable in Settings.

export const PURPOSES = [
  { id: "personal", name: "Personal or family library", one: "Shelf", many: "Shelves",
    fields: ["Location", "Condition", "Read?"] },
  { id: "reference", name: "Office or reference library", one: "Shelf", many: "Shelves",
    fields: ["Location", "Condition", "Owner"] },
  { id: "sale", name: "Donation drive or book sale", one: "Box", many: "Boxes",
    fields: ["Condition", "Price", "Category"] },
  { id: "classroom", name: "Classroom or school set", one: "Class set", many: "Class sets",
    fields: ["Condition", "Reading level"] },
  { id: "shop", name: "Shop stock", one: "Shelf", many: "Shelves",
    fields: ["Condition", "Price", "Supplier"] },
  { id: "other", name: "Something else", one: "Collection", many: "Collections", fields: [] },
];

/** The Purpose with this id, or "Something else" for an unknown or unchosen one. */
export const purposeById = id => PURPOSES.find(p => p.id === id) ?? PURPOSES.at(-1);
