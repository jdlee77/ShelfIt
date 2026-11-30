// The Phone scanner: a phone linked to a computer by its QR code, scanning for it. Both run here as
// two windows of one browser, linked through the stand-in transport instead of PeerJS's server.
import { test, expect, devices } from "@playwright/test";
import { FAKE_CAMERA_ARGS, book, barcodePicture, fakeBookDatabases, start, createCollection, titleBox, listedTitles } from "./helpers.js";

const hatchet = book("Hatchet");
const odyssey = book("The Odyssey");
test.use({ launchOptions: { args: FAKE_CAMERA_ARGS } });
const { viewport, userAgent } = devices["Desktop Chrome"];

test.describe("on a computer", () => {
  test.use({ viewport, userAgent, isMobile: false, hasTouch: false, deviceScaleFactor: 1 });

  /** The computer with Box 1 open, and a phone linked to it from the computer's QR code. */
  async function computerAndPhone(page, context, purpose) {
    await context.addInitScript(() => { window.__phoneLinkTestTransport = true; });
    await fakeBookDatabases(context);
    await start(page, purpose);
    await createCollection(page, purpose ? "Shelf A" : "Box 1");
    await page.getByRole("link", { name: /All (Boxes|Class sets)/ }).click();

    // On a computer, the top bar offers the Phone scanner.
    await page.getByRole("link", { name: "Phone scanner" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Phone scanner" })).toBeVisible();
    const qr = page.getByRole("img", { name: "Linking code for your phone" });
    await expect(qr.locator("svg")).toBeVisible();
    await expect(page.getByText("The code works once, for 10 minutes.")).toBeVisible();
    const link = await qr.getAttribute("data-link");
    expect(link).toMatch(/#phone\/[A-Z2-9]{9}$/);

    // The phone opens the link (as its camera app would from the QR code).
    const phone = await context.newPage();
    await phone.setViewportSize({ width: 390, height: 844 });
    await phone.goto(link);
    await expect(phone.getByRole("heading", { level: 1, name: "Phone scanner" })).toBeVisible();
    await expect(phone.locator(".phone-bar")).toContainText("Linked to computer · Open a");
    await expect(page.getByText("Phone scanner linked.")).toBeVisible();
    return phone;
  }
  const photo = (phone, isbn) => phone.getByLabel("Take a photo").setInputFiles(barcodePicture(isbn));

  test("link a phone by its QR code; its scans arrive on the computer's scanning screen", async ({ page, context }) => {
    const phone = await computerAndPhone(page, context);

    // Not on a scanning screen yet: the phone is told, and nothing is saved.
    await photo(phone, hatchet.isbn);
    await expect(phone.getByRole("alert")).toContainText("Open a Box on the computer and tap Scan.");

    // The computer opens Box 1 and taps Scan: the phone stands in for the camera.
    await page.getByRole("link", { name: "All Boxes" }).click();
    await page.locator(".kits a").filter({ hasText: "Box 1" }).click();
    await page.getByRole("button", { name: "Scan" }).click();
    await expect(page.getByRole("region", { name: "Phone scanner" })).toContainText("Scanning with your phone");
    await expect(page.getByRole("button", { name: "Use my phone" })).toHaveCount(0);
    await expect(phone.locator(".phone-bar")).toHaveText("Linked to computer · scanning into Box 1");

    await photo(phone, hatchet.isbn);
    await expect(phone.locator(".sent")).toHaveText(`Sent ${hatchet.isbn} ✓`);
    await expect(titleBox(page)).toHaveValue("Hatchet"); // looked up on the computer, as if its camera read it
    await page.getByRole("button", { name: "Save & scan next" }).click();
    await expect(page.getByRole("region", { name: "Phone scanner" })).toContainText(`Last scan: ${hatchet.isbn}`);

    // The same book again: one more copy, just as with the camera, shown in the computer's list.
    await photo(phone, hatchet.isbn);
    await expect(page.getByRole("status")).toContainText("Hatchet: now 2 copies.");
    await expect(page.getByRole("region", { name: "Books in Box 1" }).locator("li.latest")).toContainText("× 2");
    await page.getByRole("button", { name: "Back to Box" }).click();
    await expect(listedTitles(page)).toHaveText(["Hatchet"]);
    await expect(page.locator(".books .copies")).toHaveText(["× 2"]);
  });

  test("the phone fills in and saves each new Book, and starts scanning, without touching the computer", async ({ page, context }) => {
    const phone = await computerAndPhone(page, context);
    // The computer opens Box 1. The phone is offered its Scan button, so scanning starts from the phone.
    await page.getByRole("link", { name: "All Boxes" }).click();
    await page.locator(".kits a").filter({ hasText: "Box 1" }).click();
    const phoneForm = phone.getByRole("form", { name: "The computer's form" });
    await expect(phoneForm.getByRole("heading", { name: "Box 1" })).toBeVisible();
    await phoneForm.getByRole("button", { name: "Scan" }).click();
    await expect(page.getByRole("region", { name: "Phone scanner" })).toContainText("Scanning with your phone");
    await expect(phone.locator(".phone-bar")).toHaveText("Linked to computer · scanning into Box 1");

    // A scan opens the New Book form on both; the phone sees the looked-up title and fills in a Field.
    await photo(phone, hatchet.isbn);
    await expect(phoneForm.getByRole("heading", { name: "New Book" })).toBeVisible();
    await expect(phone.getByRole("region", { name: "Camera" })).toHaveCount(0);
    await expect(phoneForm.getByRole("textbox", { name: "Title", exact: true })).toHaveValue("Hatchet");
    await phoneForm.getByRole("textbox", { name: "Condition" }).fill("Good");
    await phoneForm.getByRole("button", { name: "Save & scan next" }).click();
    await expect(phone.locator(".sent")).toHaveText("Saved ✓");
    await expect(phone.locator(".phone-bar")).toHaveText("Linked to computer · scanning into Box 1");
    await expect(page.getByRole("region", { name: "Phone scanner" })).toContainText(`Last scan: ${hatchet.isbn}`);
    // The computer lists what's been scanned, the last one marked.
    const list = page.getByRole("region", { name: "Books in Box 1" });
    await expect(list.getByRole("heading")).toHaveText("Box 1 · 1 Book · 1 copy");
    await expect(list.locator("li.latest")).toContainText("Hatchet");

    // The next Book starts with the last one's Fields; the Pick list remembered "Good" and offers it on
    // the phone as it is typed.
    await photo(phone, odyssey.isbn);
    await expect(phoneForm.getByRole("textbox", { name: "Title", exact: true })).toHaveValue("The Odyssey");
    await expect(phoneForm.getByRole("textbox", { name: "Condition" })).toHaveValue("Good");
    await phoneForm.getByRole("textbox", { name: "Condition" }).fill("go");
    await phoneForm.getByRole("group", { name: "Condition choices" }).getByRole("button", { name: "Good" }).click();
    await expect(phoneForm.getByRole("textbox", { name: "Condition" })).toHaveValue("Good");
    await phoneForm.getByRole("textbox", { name: "Title", exact: true }).fill("The Odyssey (Fagles)");
    await phoneForm.getByRole("button", { name: "Save", exact: true }).click();

    // Save (not "& scan next") goes back to the Box on the computer; the phone offers Scan again.
    await expect(phoneForm.getByRole("heading", { name: "Box 1" })).toBeVisible();
    await expect(listedTitles(page)).toHaveText(["Hatchet", "The Odyssey (Fagles)"]);
    await page.locator(".books a").first().click();
    await expect(page.getByRole("textbox", { name: "Condition" })).toHaveValue("Good");
  });

  test("unlinking from the computer tells the phone, and the computer goes back to its own camera", async ({ page, context }) => {
    const phone = await computerAndPhone(page, context);
    await page.getByRole("link", { name: "All Boxes" }).click();
    await expect(page.getByRole("link", { name: "Phone scanner · linked" })).toBeVisible();
    await page.locator(".kits a").filter({ hasText: "Box 1" }).click();
    await page.getByRole("button", { name: "Scan" }).click();
    await page.getByRole("button", { name: "Use this computer's camera instead" }).click();
    await expect(page.getByRole("status")).toContainText("using this computer's camera");
    await expect(page.getByRole("region", { name: "Camera" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Use my phone" })).toBeVisible();
    await expect(phone.getByRole("alert")).toContainText("The computer unlinked this phone.");
  });

  test("Stop on the phone unlinks it; the computer offers to link again", async ({ page, context }) => {
    const phone = await computerAndPhone(page, context);
    await phone.getByRole("button", { name: "Stop" }).click();
    await expect(page.getByRole("alert")).toContainText("Phone scanner disconnected. The phone unlinked.");
    await expect(page.getByRole("button", { name: "Link again" })).toBeVisible();
    await page.getByRole("button", { name: "Link again" }).click();
    await expect(page.getByRole("img", { name: "Linking code for your phone" })).toBeVisible();
  });

  test("a second phone can't link with the same code", async ({ page, context }) => {
    await computerAndPhone(page, context);
    const link = await page.evaluate(() => location.href); // the computer's page; the code was used already
    const code = (await context.pages()[1].evaluate(() => location.hash)).slice("#phone/".length);
    const other = await context.newPage();
    await other.goto(link.replace(/#.*$/, `#phone/${code}`));
    await expect(other.getByRole("alert")).toContainText("Another phone is already linked to that computer.");
  });

  test("a phone scans for the Lend desk too", async ({ page, context }) => {
    const phone = await computerAndPhone(page, context, "Classroom or school set");
    await page.getByRole("link", { name: "All Class sets" }).click();
    await page.locator(".kits a").filter({ hasText: "Shelf A" }).click();
    await page.getByRole("button", { name: "Type an ISBN or title" }).click();
    await page.getByRole("textbox", { name: "ISBN" }).fill(hatchet.isbn);
    await expect(titleBox(page)).toHaveValue("Hatchet");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await page.goto(page.url().replace(/#.*$/, "#lend"));
    await page.getByLabel("Someone new").fill("Sam");
    await page.getByRole("button", { name: "Add and lend" }).click();
    await expect(phone.locator(".phone-bar")).toHaveText("Linked to computer · lending to Sam");
    await photo(phone, hatchet.isbn);
    await expect(page.locator(".notice[role=status]")).toContainText("Lent Hatchet to Sam");
  });

  test("the phone can link by typing the code shown under the QR code", async ({ page, context }) => {
    await context.addInitScript(() => { window.__phoneLinkTestTransport = true; });
    await start(page);
    await page.getByRole("link", { name: "Phone scanner" }).click();
    const code = await page.locator(".link-code strong").textContent();
    const phone = await context.newPage();
    await phone.goto(page.url().replace(/#.*$/, "#settings"));
    await phone.getByRole("link", { name: "Scan a computer's code" }).click();
    await expect(phone.getByRole("heading", { level: 1, name: "Scan a computer's code" })).toBeVisible();
    await phone.getByLabel("Or type the code shown under it").fill("nope");
    await phone.getByRole("button", { name: "Link" }).click();
    await expect(phone.getByRole("alert")).toContainText("That code isn't right");
    await phone.getByLabel("Or type the code shown under it").fill(code.toLowerCase());
    await phone.getByRole("button", { name: "Link" }).click();
    await expect(phone.locator(".phone-bar")).toContainText("Linked to computer");
  });
});

test.describe("on a phone", () => {
  test("the Phone scanner is only in Settings, not in the top bar or on scanning screens", async ({ page, context }) => {
    await fakeBookDatabases(context);
    await start(page);
    await expect(page.getByRole("link", { name: "Phone scanner" })).toHaveCount(0);
    await createCollection(page, "Box 1");
    await page.getByRole("button", { name: "Scan" }).click();
    await expect(page.getByRole("link", { name: "Use my phone" })).toHaveCount(0);
    await page.goto("/#settings");
    await expect(page.getByRole("heading", { level: 2, name: "Phone scanner" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Scan a computer's code" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Show a linking code" })).toBeVisible();
  });
});
