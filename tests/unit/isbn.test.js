// Telling ISBNs from other numbers, and putting them in one form.
import { test } from "node:test";
import assert from "node:assert/strict";
import { toIsbn13 } from "../../src/isbn.js";

test("an ISBN-13 from a book's barcode is kept as it is", () => {
  assert.equal(toIsbn13("9780140449136"), "9780140449136");
  assert.equal(toIsbn13("9791032305690"), "9791032305690"); // a 979 ISBN
});

test("hyphens, spaces and an ISBN prefix are ignored", () => {
  assert.equal(toIsbn13("978-0-14-044913-6"), "9780140449136");
  assert.equal(toIsbn13(" ISBN 978 0 14 044913 6 "), "9780140449136");
});

test("an ISBN-10 becomes its ISBN-13, so the same book always matches", () => {
  assert.equal(toIsbn13("0140449132"), "9780140449136");
  assert.equal(toIsbn13("0-8044-2957-X"), "9780804429573"); // ends in X
  assert.equal(toIsbn13("080442957x"), "9780804429573");
});

test("a wrong check digit, a shop barcode or anything else isn't an ISBN", () => {
  for (const text of ["9780140449137", "0140449131", "0036000291452", "4006381333931", "12345", "", "MX4417-22B", null]) {
    assert.equal(toIsbn13(text), null, String(text));
  }
});
