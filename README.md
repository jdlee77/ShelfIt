# shelfit

Book inventory scanner that looks up book info when scanning the ISBN.

By [Jon Lee](https://jdlee77.github.io/). A sibling of [scanit](https://github.com/jdlee77/scanit), built for books.

A phone web app for counting books. You choose what it's for (a personal library, a book sale, a classroom set and so on). Then you scan each book's ISBN barcode into a Collection, such as a Box or a Shelf. shelfit looks up the title, author, publisher and year, and counts copies when the same book is scanned again. Export sends everything as one Excel workbook.

For libraries and classrooms, **Loans** records who has which copy: choose a Borrower, scan the books they take, and scan them again when they come back. Due dates, overdue reminders (sent by you, from your own Messages or Mail app) and each Book's and Borrower's history are included. Loans can be turned on for any Purpose in Settings.

The inventory stays on the phone (see `docs/adr/0001-no-server-data-stays-on-the-phone.md`), and the Export, and a Dataset file if you save one, are the only copies that leave it. The one thing sent anywhere is each ISBN, to look it up (see `docs/adr/0002-isbn-lookup-uses-public-book-databases.md`). Terms such as Collection, Book, Copies and Purpose are defined in `CONTEXT.md`.

## Trying it on your computer

The app is plain files with no build step. From this folder:

```bash
python3 -m http.server 8790
```

Then open <http://localhost:8790> in a browser.

## Working offline, and publishing a new version

After the first visit, shelfit opens, scans and exports with no signal. Books scanned without signal are saved with their ISBN and looked up when there's signal again. A service worker (`sw.js`) keeps a copy of every app file on the phone; `app-files.js` lists them. `manifest.webmanifest` and the pictures in `icons/` let people add shelfit to the home screen.

Because phones run their saved copy, **a changed file only reaches them when the version changes.** After changing, adding or removing any app file, run:

```bash
npm run stamp
```

This rewrites `app-files.js` with the current list of files and a new fingerprint of them. A test fails if you forget. GitHub also runs every test on each push (see the Actions tab), so a forgotten stamp shows up there as a red cross.

Phones fetch a new version in the background. They switch to it the next time shelfit opens, or comes back on screen showing the main screen, as long as no other shelfit window is open. Books are kept separately, so an update never touches them.

The same applies while trying changes on your computer: run `npm run stamp`, then reload the page twice.

To redraw the icons, change `icons/make-icons.py` and run it. It needs Python with the Pillow library; nothing else does.

## Phone scanner (optional)

A phone can be the scanner for a computer running shelfit. On the computer, choose **Phone scanner** in the top bar and scan the QR code it shows with the phone (or, on the phone, **Settings → Phone scanner → Scan a computer's code**). The computer keeps the records; the phone scans, and each code it reads arrives on whatever scanning screen is open on the computer. The form that opens there (the new Item or Book, with its Fields and Pick lists) also shows on the phone, so it can be filled in and saved from the phone, and the next scan started, without touching the computer. Any refusal or question appears on both. On a phone or tablet, the option lives in Settings.

The two devices find each other through PeerJS's free public server, then send scans directly to each other, encrypted (see the Phone scanner decision record in `docs/adr/`). Both need internet to link; the same Wi-Fi works best.

`src/phone-link.js` (the link), `src/phone-scanner.js` (its screens) and `src/layout.js` (the band on a phone and the sidebar on a computer, around every screen) are **identical in [scanit](https://github.com/jdlee77/scanit) and [shelfit](https://github.com/jdlee77/shelfit)**, as is `tests/unit/phone-link.test.js`. Change them in one repo and copy them to the other. PeerJS 1.5.5 and qrcode-generator 2.0.4 are copied into `vendor/`.

## How it's put together

- `index.html`: the page.
- `src/inventory-record.js`: every rule about Collections, Books, Copies, Lookup results, the Purpose, Fields, Pick lists, Borrowers and Loans. It never touches the screen, the network or storage, so it's easy to test.
- `src/isbn.js`: tells a real ISBN from any other number, and turns 10-digit ISBNs into 13-digit ones.
- `src/purposes.js`: the Purposes, with the word each uses for a Collection and its starter Fields.
- `src/lookup.js`: asks Open Library, then Google Books, for a Book's details by ISBN.
- `src/store.js`: keeps the Inventory record in the browser's own storage (IndexedDB).
- `src/export-builder.js`: turns Collections into the `.xlsx` workbook.
- `src/scanner.js`, `src/scan-reading.js`: the camera, the barcode reader and the scanning controls, from scanit, set to read only the EAN-13 barcodes that carry ISBNs.
- `src/settings-file.js`: saves your Purpose, Fields and Pick lists to a Settings file and reads one back.
- `src/dataset-file.js`, `src/dataset-screen.js`: the Dataset file, everything (Books, Fields, Pick lists, Borrowers and Loans) in one compact .json file, saved from Settings or the Export screen and loaded (added or replacing) in Settings.
- `src/loans-screens.js`: the Loans screens: lending, returning, Borrowers and their history.
- `src/app.js`, `src/settings-screen.js`, `src/tour.js`, `src/app.css`, `src/dom.js`, `src/files.js`: the screens, the tour, and handing files to you.
- `src/offline.js`, `src/install-prompt.js`, `sw.js`, `app-files.js`: working offline, keeping stored data, and the home-screen prompt.
- `vendor/`: outside code copied into the repo so the app never needs the internet: fflate, which zips the workbook, and zxing-wasm 3.1.6, which reads barcodes.

## Tests

Install the test tools once, then run everything:

```bash
npm install
```

```bash
npm test
```

This runs two sets of tests:

- **Unit tests** (`tests/unit/`, Node's built-in runner) check the Inventory record's rules, ISBN checking, reading the book databases' answers, the Settings file and the workbook's contents.
- **App tests** (`tests/app/`, Playwright) open the real app in Chromium at phone size, click through it like a person would, and open the exported workbook to check every sheet and cell. Scanning is tested with Chromium's pretend camera, which plays a video of book barcodes, and with photo uploads. The book databases are stood in for, so the tests never reach the real ones.

The barcode pictures in `tests/fixtures/books/` are drawn by `tests/fixtures/make-isbn-codes.py` from real books' ISBNs. You only need to run that again to add a book.
