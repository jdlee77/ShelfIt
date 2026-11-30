// Lookup: fetching a Book's details from public book databases using its ISBN (see
// docs/adr/0002). Only the ISBN is sent. Open Library first, then Google Books for ISBNs Open
// Library doesn't know. Both are free and need no account or key.

export const FOUND = "found";
export const NOT_FOUND = "not found"; // neither database knows this ISBN
export const UNREACHABLE = "unreachable"; // no signal, or neither database answered: try again later

const TIMEOUT_MS = 8000;
const openLibraryUrl = isbn => `https://openlibrary.org/api/books?bibkeys=ISBN:${isbn}&format=json&jscmd=data`;
const googleBooksUrl = isbn => `https://www.googleapis.com/books/v1/volumes?q=isbn:${isbn}`;

/**
 * Look up an ISBN: { outcome: "found", details } where details is { title, author, publisher, year },
 * or { outcome: "not found" } or { outcome: "unreachable" }. Never throws.
 */
export async function lookUpIsbn(isbn, { fetch = globalThis.fetch } = {}) {
  let answered = false;
  for (const [url, read] of [[openLibraryUrl(isbn), json => fromOpenLibrary(json, isbn)], [googleBooksUrl(isbn), fromGoogleBooks]]) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!response.ok) continue;
      answered = true;
      const details = read(await response.json());
      if (details) return { outcome: FOUND, details };
    } catch { /* no signal, timed out, or not JSON: try the next one */ }
  }
  return { outcome: answered ? NOT_FOUND : UNREACHABLE };
}

/** Book details from Open Library's answer, or null if it doesn't know the ISBN. */
export function fromOpenLibrary(json, isbn) {
  const book = json?.[`ISBN:${isbn}`];
  if (!book?.title) return null;
  return details({
    title: book.subtitle ? `${book.title}: ${book.subtitle}` : book.title,
    author: (book.authors ?? []).map(a => a.name),
    publisher: (book.publishers ?? []).map(p => p.name),
    date: book.publish_date,
  });
}

/** Book details from Google Books' answer, or null if it doesn't know the ISBN. */
export function fromGoogleBooks(json) {
  const info = json?.items?.[0]?.volumeInfo;
  if (!info?.title) return null;
  return details({
    title: info.subtitle ? `${info.title}: ${info.subtitle}` : info.title,
    author: info.authors ?? [],
    publisher: info.publisher ? [info.publisher] : [],
    date: info.publishedDate,
  });
}

function details({ title, author, publisher, date }) {
  const names = list => [...new Set(list.map(n => String(n).trim()).filter(Boolean))].join(", ");
  return {
    title: String(title).trim(),
    author: names(author),
    publisher: names(publisher),
    year: String(date ?? "").match(/\d{4}/)?.[0] ?? "",
  };
}
