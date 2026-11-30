# Lookup sends ISBNs, and only ISBNs, to public book databases

Typing every title and author is slow and error-prone, so shelfit fills in Book details by sending a Book's ISBN to Open Library and, when Open Library doesn't know it, to Google Books. Both are free and need no account or key. This is the one exception to ADR 0001's "no server": only the ISBN leaves the phone, never Collection names, Notes, Fields or counts, and the inventory itself still exists off the phone only in the Export. Lookup is never required: with no signal a Book is saved with just its ISBN and looked up later, and every detail can be typed or corrected by hand.

## Considered Options

- **No Lookup (type everything):** fully offline and private, but slow enough to defeat the point of scanning.
- **A bundled ISBN database on the phone:** works offline, but tens of millions of editions would be far too large to download.
- **Our own lookup server:** could cache and combine sources, but brings running costs and accounts, which ADR 0001 rules out.

## Consequences

- If either service changes or withdraws its free access, Lookup degrades to "Not found: type the Title"; recording and Export keep working.
- The ISBNs being looked up are visible to those services, as any web request is.
