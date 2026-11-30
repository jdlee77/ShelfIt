# shelfit

A phone-based tool for taking inventory of books by scanning each Book's ISBN barcode, then handing the record off as an Excel workbook. A sibling of scanit, built for books.

## Language

**Collection**:
A named group of Books counted together, such as one box of donations or one shelf. Shown under the word its Purpose gives it (Box, Shelf, Class set), but always the same thing.
_Avoid_: kit, group, batch, list

**Book**:
One title in one edition within a Collection, identified by its ISBN (or, for a book without one, by its typed Title), with its Book details and how many Copies of it were counted. The same ISBN may appear in more than one Collection.
_Avoid_: item, record, entry, title (as a noun for the whole record)

**Book details**:
The Title, Author, Publisher and Year of a Book, filled in by Lookup or typed, and always editable. Every Book has them; only the Title is required for a Book without an ISBN.
_Avoid_: metadata, info

**ISBN**:
The International Standard Book Number printed on a book, usually as the barcode on the back cover. It identifies an edition, so every copy of that edition shares it.
_Avoid_: barcode, serial, UPC, code

**Copies**:
How many physical books of one Book were counted. Scanning a Book's ISBN again adds one Copy rather than a second Book.
_Avoid_: quantity, count, stock

**Purpose**:
What shelfit is being used for, such as a personal library or a book sale. Chosen during onboarding and changeable in Settings. It sets the word shown for a Collection and adds its starter Fields; changing it never removes Fields or touches the Books already recorded.
_Avoid_: mode, profile, template

**Lookup**:
Fetching a Book's title, author and other details from a public book database using its ISBN. Needs a connection; without one, the Book is recorded with its ISBN and looked up later.
_Avoid_: search, sync, fetch

**Field**:
A named detail recorded for every Book besides its Book details, such as Condition or Price. There is one shared list of Fields.
_Avoid_: column, property, attribute

**Pick list**:
The remembered values for one Field, growing each time a new value is entered, offered back as choices later.
_Avoid_: dropdown, options

**Settings**:
The Purpose, the Fields and their Pick lists. Settings can be saved to and loaded from a Settings file; Books are not part of Settings.

**Export**:
An Excel workbook holding a Summary sheet, then one sheet per included Collection. The Export is the only copy of the inventory that exists off the phone.
_Avoid_: backup, report
