# No server: the inventory stays on the phone, and the Export is the only off-device copy

shelfit has no server or database of its own. Collections, Books and Settings live in the phone's browser storage, Settings can be saved to and loaded from a Settings file, and the Excel Export is the only copy of the inventory that leaves the phone. We chose this so the app costs nothing to run, needs no accounts or credentials, keeps working with no signal, and can be hosted as static files on GitHub Pages. (Inherited from scanit; see ADR 0002 for the one outside service shelfit does use.)

## Consequences

- Clearing the browser's data, or the browser evicting storage after a long period of non-use, loses any Collection not yet exported. The app reminds the user about Collections that are unexported or changed since their last Export.
- Collections cannot move between phones: the Export cannot be loaded back in. Settings files can.
- Adding sharing or sync between phones later means adding a server, which reopens this decision.
