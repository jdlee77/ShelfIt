// Lookup: reading the two book databases' answers, and trying them in order.
import { test } from "node:test";
import assert from "node:assert/strict";
import { lookUpIsbn, fromOpenLibrary, fromGoogleBooks } from "../../src/lookup.js";

const ISBN = "9781416936473";
const OPEN_LIBRARY = { [`ISBN:${ISBN}`]: {
  title: "Hatchet", authors: [{ name: "Gary Paulsen" }],
  publishers: [{ name: "Simon & Schuster Books for Young Readers" }], publish_date: "Jan 01, 2007",
} };
const GOOGLE = { totalItems: 1, items: [{ volumeInfo: {
  title: "The Odyssey", subtitle: "A New Translation", authors: ["Homer", "Emily Wilson"],
  publisher: "W. W. Norton & Company", publishedDate: "2017-11-07",
} }] };

test("Open Library's answer gives title, author, publisher and year", () => {
  assert.deepEqual(fromOpenLibrary(OPEN_LIBRARY, ISBN), {
    title: "Hatchet", author: "Gary Paulsen", publisher: "Simon & Schuster Books for Young Readers", year: "2007",
  });
  assert.equal(fromOpenLibrary({}, ISBN), null);
});

test("Google Books' answer gives the same, with a subtitle and several authors joined", () => {
  assert.deepEqual(fromGoogleBooks(GOOGLE), {
    title: "The Odyssey: A New Translation", author: "Homer, Emily Wilson", publisher: "W. W. Norton & Company", year: "2017",
  });
  assert.equal(fromGoogleBooks({ totalItems: 0 }), null);
});

/** A stand-in for fetch: answers for each database, or "offline" to fail like a lost connection. */
function fakeFetch({ openLibrary, google }) {
  const calls = [];
  const answer = body => body === "offline" ? Promise.reject(new TypeError("Failed to fetch"))
    : Promise.resolve({ ok: true, json: async () => body });
  const fetch = url => { calls.push(url); return answer(url.includes("openlibrary") ? openLibrary : google); };
  return { fetch, calls };
}

test("Open Library is asked first, sending only the ISBN", async () => {
  const { fetch, calls } = fakeFetch({ openLibrary: OPEN_LIBRARY, google: GOOGLE });
  const result = await lookUpIsbn(ISBN, { fetch });
  assert.equal(result.outcome, "found");
  assert.equal(result.details.title, "Hatchet");
  assert.deepEqual(calls, [`https://openlibrary.org/api/books?bibkeys=ISBN:${ISBN}&format=json&jscmd=data`]);
});

test("Google Books is asked when Open Library doesn't know the ISBN", async () => {
  const { fetch, calls } = fakeFetch({ openLibrary: {}, google: GOOGLE });
  const result = await lookUpIsbn(ISBN, { fetch });
  assert.equal(result.details.title, "The Odyssey: A New Translation");
  assert.equal(calls.length, 2);
  assert.match(calls[1], /^https:\/\/www\.googleapis\.com\/books\/v1\/volumes\?q=isbn:9781416936473$/);
});

test("neither knowing the ISBN is 'not found'; no answer at all is 'unreachable'", async () => {
  assert.deepEqual(await lookUpIsbn(ISBN, fakeFetch({ openLibrary: {}, google: { totalItems: 0 } })), { outcome: "not found" });
  assert.deepEqual(await lookUpIsbn(ISBN, fakeFetch({ openLibrary: "offline", google: "offline" })), { outcome: "unreachable" });
  assert.equal((await lookUpIsbn(ISBN, fakeFetch({ openLibrary: "offline", google: GOOGLE }))).outcome, "found");
});
