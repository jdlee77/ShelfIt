// The tour: a short, step-by-step introduction to shelfit, offered on the list of Collections to
// people who haven't taken it, and always available from Help. Its words follow the Purpose (Box,
// Shelf...). Also the author credit shown around the app.
import { el } from "./dom.js";

export const AUTHOR = { name: "Jon Lee", url: "https://jdlee77.github.io/" };

const SEEN_KEY = "shelfit.tourOffered";

/**
 * The tour's steps, worded for what a Collection is called ({ one: "Box", many: "Boxes" }). Each
 * step: a title, a sentence or two, a few short points, and optionally a button that opens the
 * screen being described ({ label, href }).
 */
export function tourSteps({ one, many }, { loans = false } = {}) {
  const steps = [
    {
      title: "Welcome to shelfit",
      intro: "shelfit counts books by scanning the ISBN barcode on each one. It looks up the title and author for you, "
        + "and Export sends everything as one Excel workbook.",
      points: [
        `A ${one} is a group of books you count together.`,
        "A Book is one title in one edition. Copies says how many of it you counted.",
        "Use it on a phone on its own, or on a computer with your phone as the scanner.",
        "Everything stays on this device until you Export it.",
      ],
    },
    {
      title: "Find your way around",
      intro: "shelfit is laid out for the screen you're on.",
      points: [
        `On a phone, the bar across the top has Help and Settings on the right, and a back link on the left inside a ${one}.`,
        `On a computer, the sidebar lists every ${one} with its count, and has ${loans ? "Loans, " : ""}Phone scanner, Export, Help and Settings.`,
        "Settings ends with the version you're running, so you can tell when an update has arrived.",
      ],
    },
    {
      title: "Your Purpose and Fields",
      intro: `Your Purpose (a book sale, a library, a classroom...) sets the word shelfit uses, now ${one}, and adds a few `
        + "starter Fields. Fields are the extra details you record for every Book, such as Condition or Price.",
      points: [
        "Change the Purpose any time in Settings. It never removes anything.",
        "Add a Field: type a name under New Field, then tap Add Field. Use ↑ and ↓ to set the order.",
        "Rename or remove a Field any time. Removing one also removes its values from saved Books.",
      ],
      action: { label: "Open Settings", href: "#settings" },
    },
    {
      title: "Pick lists and the Settings file",
      intro: "Each Field remembers the values you enter as its Pick list. Next time, tap a value instead of typing it.",
      points: [
        "Pick lists grow by themselves as you count.",
        "Fix a typo in Settings: open the Field's Pick list and tap Rename.",
        "Save Settings file to share your Purpose, Fields and Pick lists with a helper, who taps Load Settings file "
          + `on their device. ${many} and Books are never part of it.`,
      ],
      action: { label: "Open Settings", href: "#settings" },
    },
    {
      title: `Create a ${one}`,
      intro: `On the main screen, type a name such as ${one} 1 and tap Create ${one}.`,
      points: [
        `Tap a ${one} to open it.`,
        `Inside a ${one}, Edit ${one} lets you rename it and add Notes: where it is, who counted it, what's in it.`,
        `Notes appear at the top of that ${one}'s sheet in the Export.`,
      ],
      action: { label: `Go to your ${many}`, href: "#" },
    },
    {
      title: "Scan Books",
      intro: `Open a ${one}, tap Scan, and point the camera at the barcode on the back cover so it sits inside the white box.`,
      points: [
        "When it reads one it beeps, flashes and buzzes, then looks up the title, author, publisher and year.",
        "Check the details, fill in your Fields, then tap Save & scan next to keep going.",
        "The camera starts on the phone's main back lens at 1.0×. Use the Zoom slider for small barcodes, "
          + "or choose another lens from the Camera list.",
        "Struggling to read one? Tap the picture for a still shot, turn on the flashlight, or use Take a photo.",
        "Each new Book starts with the previous Book's Field values, so change only what's different.",
      ],
    },
    {
      title: "Counting copies",
      intro: `Scan a book that's already in this ${one} and shelfit adds one copy, with no form to fill in.`,
      points: [
        "You'll see, for example, \"Hatchet: now 3 copies\". Tap Undo if that was a mistake.",
        "Counted a stack by hand? Open the Book and set Copies with − and +.",
        `If the book is in another ${one} too, shelfit tells you but doesn't stop you.`,
      ],
    },
    {
      title: "No ISBN, or no signal",
      intro: "Not every book has an ISBN, and not every place has signal. shelfit copes with both.",
      points: [
        "No barcode? Tap Type an ISBN or title. Books from before about 1970 have no ISBN: just type the Title.",
        "A price sticker or library label isn't an ISBN: shelfit says so and offers Type the title.",
        "With no signal, a Book is saved with its ISBN and looked up when there's signal again, "
          + "or when you tap Look up missing titles.",
        "Not found anywhere? Type the Title yourself.",
      ],
    },
    {
      title: "Link your phone to a computer",
      intro: "Working at a computer? Use your phone as its scanner. The computer keeps the records; the phone does the scanning.",
      points: [
        "On the computer, choose Phone scanner in the sidebar. It shows a QR code.",
        "Scan that code with your phone's camera. It opens shelfit on the phone, linked to the computer.",
        "Or, in shelfit on the phone, go to Settings → Phone scanner → Scan a computer's code, or type the code shown under the QR code.",
        "A code works for one phone, for 10 minutes. Both devices need internet; the same Wi-Fi works best.",
      ],
      action: { label: "Open Phone scanner", href: "#phone" },
    },
    {
      title: "Scan from your phone",
      intro: `Once linked, you can count a whole ${one} from the phone without touching the computer.`,
      points: [
        `Open a ${one} on the computer. The phone shows its Scan button: tap it to start the camera.`,
        "Each new Book opens the Book form on both screens, with the details looked up. Fill it in on the phone and tap Save & scan next.",
        `The computer lists the ${one}'s Books as they arrive, newest first, with the latest marked; a second copy counts there too.`,
        ...(loans ? ["At the Lend or Return desk on the computer, the phone scans the books going out or coming back."] : []),
        "Tap Stop on the phone, or Use this computer's camera instead on the computer, to unlink. Nothing is kept on the phone.",
      ],
    },
    {
      title: "Fix mistakes",
      intro: "Nothing is final: you can correct anything at any time.",
      points: [
        `Tap any Book in a ${one} to change its details, Fields or Copies, or to delete it.`,
        `To move a Book to another ${one}, delete it, then scan it into the other ${one}.`,
        `Delete ${one} is under Edit ${one}. It asks first, and warns you if it hasn't been exported.`,
      ],
    },
    {
      title: "Export and share",
      intro: `The Export is the only copy of your ${many} that leaves this device, so send it often.`,
      points: [
        `Tap Export. Untick any ${many} to leave out, then tap Export again.`,
        "On a phone, the Share menu opens: send the workbook by email, Teams, Drive and so on. On a computer, it downloads.",
        `The workbook has a Summary sheet, then one sheet per ${one}, with Books listed by Title.`,
        `Each ${one} shows Not exported yet, Exported or Changed since export, and a reminder counts the ones still to send.`,
      ],
    },
    loans && {
      title: "Lend books",
      intro: "Loans records who has which copy, and when it's due back.",
      points: [
        "Tap Loans (on the main screen, or in the sidebar on a computer), then Lend. Choose someone (or add them), then scan each book they're taking.",
        "To take books back, tap Return and scan each one. You can also return a book from the Loans list.",
        "Each Loan is due back after the loan period (set in Settings). Overdue ones are listed first, "
          + "and if you've saved a phone number or email, Send a reminder opens a ready-made message.",
        "A Book's screen shows how many copies are in and out, and who had it before.",
      ],
    },
    {
      title: "Use it anywhere",
      intro: "After your first visit, shelfit opens, scans and exports with no signal.",
      points: [
        "Add shelfit to your home screen so it opens like an app. On iPhone: tap Share, then Add to Home Screen.",
        "On iPhone, do that before counting: the Home Screen app keeps its own data, separate from Safari.",
        "Safari can delete a website's saved data after about seven days without a visit. The Home Screen app keeps it.",
        "Updates arrive by themselves: close shelfit and open it again to switch. Tap Help to see this tour again.",
      ],
    },
  ];
  return steps.filter(Boolean);
}

/** "shelfit by Jon Lee", linking to Jon's contact page. */
export function madeBy() {
  return el("p", { class: "made-by" }, "shelfit by ",
    el("a", { href: AUTHOR.url, target: "_blank", rel: "noopener" }, AUTHOR.name));
}

const tourLink = n => `#help/${n}`;

/** Step n (1 to the number of steps) of the tour, worded for what a Collection is called. */
export function tourScreen(n, word, options) {
  rememberOffered(); // opening the tour answers the offer on the main screen
  const steps = tourSteps(word, options);
  const total = steps.length;
  const step = steps[Math.min(Math.max(n, 1), total) - 1];
  const number = steps.indexOf(step) + 1;
  const isLast = number === total;

  const nav = el("div", { class: "tour-nav" },
    number > 1 ? el("a", { href: tourLink(number - 1), class: "button secondary" }, "Back") : el("span"),
    isLast ? el("a", { href: "#", class: "button" }, "Start using shelfit")
      : el("a", { href: tourLink(number + 1), class: "button" }, "Next"));

  return [
    el("nav", { class: "top split" },
      el("a", { href: "#", class: "back" }, `All ${word.many}`),
      isLast ? el("span") : el("a", { href: "#" }, "Skip tour")),
    el("p", { class: "meta tour-progress" }, `Step ${number} of ${total}`),
    el("div", { class: "tour-dots", "aria-hidden": "true" },
      ...steps.map((_, i) => el("span", { class: i + 1 === number ? "on" : "" }))),
    el("h1", {}, step.title),
    el("p", { class: "tour-intro" }, step.intro),
    el("ul", { class: "tour-points" }, ...step.points.map(point => el("li", {}, point))),
    step.action ? el("a", { href: step.action.href, class: "button secondary tour-action" }, step.action.label) : "",
    nav,
    isLast ? madeBy() : "",
  ];
}

function wasOffered() {
  try { return localStorage.getItem(SEEN_KEY) === "yes"; } catch { return false; }
}
function rememberOffered() {
  try { localStorage.setItem(SEEN_KEY, "yes"); } catch { /* offered again next time; harmless */ }
}

/** The "New to shelfit?" offer for the main screen, or "" once the tour was taken or the offer turned down. */
export function tourOffer() {
  if (wasOffered()) return "";
  const notNow = el("button", { type: "button", class: "secondary small-button" }, "Not now");
  const box = el("aside", { class: "tour-offer", "aria-label": "Take the tour" },
    el("p", {}, el("strong", {}, "New to shelfit? "),
      "A short tour shows how to scan Books, count copies, use your phone as a computer's scanner, fix mistakes and Export."),
    el("div", { class: "row" }, el("a", { href: tourLink(1), class: "button small-button" }, "Take the tour"), notNow));
  notNow.addEventListener("click", () => { rememberOffered(); box.remove(); });
  return box;
}
