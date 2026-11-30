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
How many physical books of one Book were counted. Scanning a Book's ISBN again adds one Copy rather than a second Book. Lending a Copy doesn't change how many there are: a Copy is either in or on Loan.
_Avoid_: quantity, count, stock

**Loan**:
One Copy of a Book lent to a Borrower: when it went out, when it's due back, and, once returned, when it came back. Returned Loans are kept as the Loan history of the Book and the Borrower.
_Avoid_: checkout, rental, booking

**Borrower**:
A person Copies are lent to, known by name, with optional contact details and a note. Kept in one list for all Collections.
_Avoid_: patron, member, customer, user

**Due date**:
When a Loan's Copy should come back: the default loan period after it went out, unless changed for that Loan. A Loan still out after its Due date is overdue.
_Avoid_: deadline, return date (for the expected date)

**Loans** (the part of shelfit):
Lending Copies to Borrowers and recording their return. On for the library and classroom Purposes, off for the others, and switchable in Settings.

**Purpose**:
What shelfit is being used for, such as a personal library or a book sale. Chosen during onboarding and changeable in Settings. It sets the word shown for a Collection, adds its starter Fields, and turns Loans on or off; changing it never removes Fields or touches the Books or Loans already recorded.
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
The Purpose, the Fields and their Pick lists, whether Loans are on, and the default loan period. Settings can be saved to and loaded from a Settings file; Books are not part of Settings.

**Phone scanner**:
A phone linked to a computer running shelfit, used as its camera and its keypad: each code it reads is sent to the computer, which records it as if it had read it itself, and the form that opens on the computer is shown on the phone to fill in and save there. While linked, the phone keeps nothing and its own records aren't touched. Optional: each device also works on its own.
_Avoid_: remote, paired phone, client, companion

**Link**:
The connection between a computer and its Phone scanner, made by scanning a one-time linking code shown on the computer, and ended with Unlink or when the connection is lost for good.
_Avoid_: pair, sync, session, connection

**Dataset file**:
Everything recorded in shelfit (every Collection with its Books and Notes, the Purpose, Fields and Pick lists, Borrowers and Loans) as one compact .json file, for sharing with someone or moving to another device. Loading one asks whether to add it to this device's (nothing here is removed; Borrowers are matched by name) or replace everything here. It isn't an Export: saving one doesn't mark Collections as exported.
_Avoid_: backup, import, database

**Export**:
An Excel workbook holding a Summary sheet, then one sheet per included Collection. The Export (and any Dataset file saved) are the only copies of the inventory that exist off the device.
_Avoid_: backup, report
