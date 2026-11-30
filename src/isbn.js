// ISBNs: telling a real ISBN from any other number, and putting it in one standard form.
// Pure: no page or network access.

/**
 * The 13-digit ISBN in what was scanned or typed, or null if it isn't a valid ISBN.
 * Accepts ISBN-13 (978 or 979, as printed in a book's barcode) and the older 10-digit ISBN
 * (last character may be X), with or without spaces and hyphens. An ISBN-10 is turned into its
 * ISBN-13, so the same book always matches however it was entered.
 */
export function toIsbn13(text) {
  const clean = String(text ?? "").replace(/[\s-]/g, "").toUpperCase().replace(/^ISBN:?/, "");
  if (/^97[89]\d{10}$/.test(clean)) return check13(clean.slice(0, 12)) === clean[12] ? clean : null;
  if (/^\d{9}[\dX]$/.test(clean) && check10(clean.slice(0, 9)) === clean[9]) {
    const first12 = "978" + clean.slice(0, 9);
    return first12 + check13(first12);
  }
  return null;
}


function check13(first12) {
  const sum = [...first12].reduce((total, d, i) => total + Number(d) * (i % 2 ? 3 : 1), 0);
  return String((10 - (sum % 10)) % 10);
}

function check10(first9) {
  const sum = [...first9].reduce((total, d, i) => total + Number(d) * (10 - i), 0);
  const check = (11 - (sum % 11)) % 11;
  return check === 10 ? "X" : String(check);
}
