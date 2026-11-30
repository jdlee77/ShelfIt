// Scanning books through Chromium's fake camera, which plays a looping video of Hatchet,
// The Odyssey, then a shop barcode (see fake-camera.js).
import { test, expect } from "@playwright/test";
import { SCAN_VIDEO } from "./fake-camera.js";
import { FAKE_CAMERA_ARGS, fakeBookDatabases, start, createCollection, isbnBox, titleBox, listedTitles } from "./helpers.js";

test.use({ launchOptions: { args: [...FAKE_CAMERA_ARGS, `--use-file-for-fake-video-capture=${SCAN_VIDEO}`] } });

const READ_TIMEOUT = { timeout: 20000 };

test("scan books one after another with Save & scan next; a shop barcode isn't an ISBN", async ({ page, context }) => {
  await fakeBookDatabases(context);
  await start(page);
  await createCollection(page, "Box 1");
  await page.getByRole("button", { name: "Scan" }).click();

  // Whichever book comes round first, save it and scan on until both are in.
  const seen = new Set();
  while (seen.size < 2) {
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/New Book|That's not an ISBN/, READ_TIMEOUT);
    if (await page.getByRole("heading", { level: 1, name: "That's not an ISBN" }).isVisible()) {
      await expect(page.getByRole("alert")).toContainText("4006381333931");
      seen.add("not an ISBN");
      await page.getByRole("button", { name: "Scan again" }).click();
      continue;
    }
    await expect(titleBox(page)).not.toHaveValue("");
    seen.add(await titleBox(page).inputValue());
    await page.getByRole("button", { name: "Save & scan next" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Scan Books" })).toBeVisible();
    if (seen.has("Hatchet") && seen.has("The Odyssey")) break;
  }
  await page.getByRole("button", { name: "Back to Box" }).click();
  await expect(listedTitles(page)).toHaveCount(2);
  expect([...(await listedTitles(page).allTextContents())].sort()).toEqual(["Hatchet", "The Odyssey"]);

  // The camera is off once back in the Box.
  expect(await page.evaluate(() => document.querySelectorAll("video").length)).toBe(0);
});
