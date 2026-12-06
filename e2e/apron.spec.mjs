// Phone-size checks of the built web copy, in Chromium and WebKit (Safari's engine).
// Each test starts from an empty browser, the way a new visitor does.
import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const APP = "/tiptracker/";
// The address the site is moving to (src/web/address.ts NEXT_BASE). serve.mjs stands in for it.
const NEXT = "/apron-pocket/";
const shots = path.join(path.dirname(fileURLToPath(import.meta.url)), "output", "shots");
fs.mkdirSync(shots, { recursive: true });

/** A phone-size JPEG of the screen, kept in the phone-screenshots artifact. */
async function shot(page, name) {
  await page.screenshot({ path: path.join(shots, `${test.info().project.name}-${name}.jpg`), type: "jpeg", quality: 70, scale: "css" });
}

/** A text box by its label. Buttons such as the "Sales" tip-out base share some labels. */
function field(page, label) {
  return page.getByRole("textbox", { name: label, exact: true });
}

/** First visit: Welcome, Skip, Quick intro, then Home. */
async function setUp(page) {
  await page.goto(APP);
  await page.getByRole("button", { name: "Skip", exact: true }).click();
  await field(page, "Name").fill("Test night");
  await page.getByRole("button", { name: "Server", exact: true }).click();
  await field(page, "Hourly wage").fill("16.50");
  await page.getByRole("button", { name: "That's me", exact: true }).click();
  await expect(page.getByRole("button", { name: "Log shift", exact: true })).toBeVisible();
}

/** Opens Log shift and types total hours and guest tips. */
async function startShift(page, { hours, tips }) {
  await page.getByRole("button", { name: "Log shift", exact: true }).click();
  await field(page, "Hours").fill(hours);
  await field(page, "Guest tips").fill(tips);
}

function dialog(page) {
  return page.getByRole("alertdialog");
}

/** Shifts in the browser's saved ledger, read straight from IndexedDB. */
function savedShiftCount(page) {
  return page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open("tiptracker", 1);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const get = db.transaction("ledger").objectStore("ledger").get("state");
          get.onerror = () => reject(get.error);
          get.onsuccess = () => {
            db.close();
            resolve(get.result ? JSON.parse(get.result).shifts.length : 0);
          };
        };
      }),
  );
}

/** Waits until the offline worker is running and has saved the app page. */
async function waitForSavedCopy(page) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await expect
    .poll(() =>
      page.evaluate(async (app) => {
        for (const key of await caches.keys()) {
          if (await (await caches.open(key)).match(app)) return true;
        }
        return false;
      }, APP),
    )
    .toBe(true);
}

/** From here on, the server answers like GitHub Pages after the move: nothing at APP, the site at NEXT. */
async function moveTheSite(context, baseURL) {
  await context.addCookies([
    { name: "gone", value: APP.slice(1, -1), url: baseURL },
    { name: "next", value: NEXT.slice(1, -1), url: baseURL },
  ]);
}

async function pressBack(page) {
  const back = page.locator('[aria-label="Go back"], [aria-label$=", back"]').first();
  const shown = await back.waitFor({ state: "visible", timeout: 3_000 }).then(
    () => true,
    () => false,
  );
  if (shown) await back.click();
  else await page.goBack();
}

test("a slow night saves after the warning, and Delete works", async ({ page }) => {
  await setUp(page);
  await shot(page, "01-home");

  // Spec fixture D: $20 in tips, $875 in sales at 4%, so the tip-out is bigger than the tips.
  await startShift(page, { hours: "5", tips: "20" });
  await field(page, "Percent").fill("4");
  await field(page, "Sales").fill("875");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog(page)).toContainText("Tip-out is more than your tips");
  await shot(page, "02-save-warning");
  await dialog(page).getByRole("button", { name: "Save it", exact: true }).click();

  await expect(page.getByText("Total hours entered.")).toBeVisible();
  await expect(page.getByText("$67.50").first()).toBeVisible();
  await shot(page, "03-shift-saved");
  expect(await savedShiftCount(page)).toBe(1);

  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(dialog(page)).toContainText("This can’t be undone.");
  await shot(page, "04-delete-question");
  await dialog(page).getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByText("No shifts yet. Log tonight when you clock out.")).toBeVisible();
  expect(await savedShiftCount(page)).toBe(0);
});

test("leaving a half-filled shift asks first", async ({ page }) => {
  await setUp(page);
  await page.getByRole("button", { name: "Log shift", exact: true }).click();
  await field(page, "Hours").fill("3");

  await pressBack(page);
  await expect(dialog(page)).toContainText("Discard this shift?");
  await shot(page, "05-discard-question");
  await dialog(page).getByRole("button", { name: "Keep editing", exact: true }).click();
  await expect(field(page, "Hours")).toHaveValue("3");

  await pressBack(page);
  await dialog(page).getByRole("button", { name: "Discard", exact: true }).click();
  await expect(page.getByRole("button", { name: "Log shift", exact: true })).toBeVisible();
  expect(await savedShiftCount(page)).toBe(0);
});

test("switching role after typing asks which tip-out to use", async ({ page }) => {
  await setUp(page);
  await page.getByRole("button", { name: "Log shift", exact: true }).click();
  await field(page, "Hourly wage").fill("18");
  await page.getByRole("button", { name: "Bartender", exact: true }).click();
  await expect(dialog(page)).toContainText("Bartender usually has no tip-out. Use that?");
  await dialog(page).getByRole("button", { name: "Keep mine", exact: true }).click();
  await expect(field(page, "Hourly wage")).toHaveValue("18");
});

test("Budget's tax percent keeps a decimal", async ({ page }) => {
  await setUp(page);
  await page.goto(`${APP}budget`, { waitUntil: "domcontentloaded" });
  const percent = field(page, "Percent of the week");
  await percent.pressSequentially("7.5", { delay: 80 });
  await expect(percent).toHaveValue("7.5");
  await expect(page.getByText(/Set aside 7\.5% of this week/)).toBeVisible();
  await shot(page, "06-budget-tax");
});

test.describe("after midnight", () => {
  test.use({ timezoneId: "America/Los_Angeles" });

  test("a close logged at 12:40am starts on the night before", async ({ page }) => {
    await page.clock.install({ time: new Date("2026-12-09T00:40:00-08:00") });
    await setUp(page);
    await page.getByRole("button", { name: "Log shift", exact: true }).click();
    await expect(page.getByText("Tue, Dec 8", { exact: true })).toBeVisible();
    await shot(page, "07-late-night-date");
  });
});

test("two open tabs keep each other's shifts", async ({ page, context }) => {
  await setUp(page);
  const other = await context.newPage();
  await other.goto(APP);
  await startShift(other, { hours: "5", tips: "100" });
  await other.getByRole("button", { name: "Save", exact: true }).click();
  await expect(other.getByText("Total hours entered.")).toBeVisible();

  // The first tab loaded before the other one saved. Its save used to write its old copy back.
  await startShift(page, { hours: "6", tips: "50" });
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Total hours entered.")).toBeVisible();
  expect(await savedShiftCount(page)).toBe(2);
});

test("opens with no signal after one visit", async ({ page, context, browserName }) => {
  // Playwright can only take a page offline under a service worker in Chromium. In WebKit,
  // page.goto offline fails inside Playwright itself, so Safari is checked by hand on the phone.
  test.skip(browserName === "webkit", "Playwright's offline mode doesn't run service workers in WebKit");
  await setUp(page);
  await waitForSavedCopy(page);

  await context.setOffline(true);
  await page.goto(APP);
  await expect(page.getByRole("button", { name: "Log shift", exact: true })).toBeVisible();
  await shot(page, "08-offline-home");
  await context.setOffline(false);
});

test("backup, CSV, and restore work end to end", async ({ page, browser, baseURL }) => {
  await setUp(page);
  await startShift(page, { hours: "6", tips: "180" });
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Total hours entered.")).toBeVisible();

  // Home asks for a first backup once there is a shift.
  await page.goto(APP, { waitUntil: "domcontentloaded" });
  await expect(page.getByText(/^No backup yet/)).toBeVisible();
  await shot(page, "09-backup-reminder");
  const backupDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save a backup", exact: true }).click();
  const backup = await backupDownload;
  expect(backup.suggestedFilename()).toMatch(/\.json$/);
  const backupPath = test.info().outputPath("backup.json");
  await backup.saveAs(backupPath);
  await expect(page.getByText("Backup downloaded.")).toBeVisible();

  // Settings shows the date, and the CSV has the new columns.
  await page.goto(`${APP}settings`, { waitUntil: "domcontentloaded" });
  await expect(page.getByText(/^Last backup: /)).toBeVisible();
  const csvDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Make a CSV of my shifts", exact: true }).click();
  const csvPath = test.info().outputPath("shifts.csv");
  await (await csvDownload).saveAs(csvPath);
  const csv = fs.readFileSync(csvPath, "utf8").split("\n");
  expect(csv[0]).toContain("cash_tips,card_tips,tip_share,sales,tip_out,net_tips,take_home");
  expect(csv).toHaveLength(2);

  // A different browser profile restores it, through the in-app question.
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch } = test.info().project.use;
  const fresh = await browser.newContext({ viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, baseURL });
  const other = await fresh.newPage();
  await setUp(other);
  await other.goto(`${APP}settings`, { waitUntil: "domcontentloaded" });
  const chooser = other.waitForEvent("filechooser");
  await other.getByRole("button", { name: "Restore from backup", exact: true }).click();
  await (await chooser).setFiles(backupPath);
  await expect(dialog(other)).toContainText("Replace everything with this backup?");
  await dialog(other).getByRole("button", { name: "Replace everything", exact: true }).click();
  await expect(other.getByText("Backup restored.")).toBeVisible();
  expect(await savedShiftCount(other)).toBe(1);
  await fresh.close();
});

test("a Safari tab on iPhone shows the Home Screen hint", async ({ page }) => {
  // Real iPhone Safari has navigator.standalone (false in a tab). Playwright's WebKit doesn't.
  await page.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: false, configurable: true }));
  await setUp(page);
  await expect(page.getByText("Add Apron Pocket to your Home Screen")).toBeVisible();
  await shot(page, "10-home-screen-hint");
  await page.getByRole("button", { name: "Not now", exact: true }).click();
  await expect(page.getByText("Add Apron Pocket to your Home Screen")).toBeHidden();
  await page.goto(APP, { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("button", { name: "Log shift", exact: true })).toBeVisible();
  await expect(page.getByText("Add Apron Pocket to your Home Screen")).toBeHidden();
});

test("the year-end report adds up a logged shift", async ({ page }) => {
  await setUp(page);
  await startShift(page, { hours: "6", tips: "180" });
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Total hours entered.")).toBeVisible();

  await page.goto(`${APP}summary`, { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Year-end tip report", exact: true }).click();
  const totals = page.getByText(/^Totals for \d{4}$/);
  await expect(totals).toBeVisible();
  // 6 hours at $16.50 is $99.00, plus $180.00 in tips.
  await expect(page.getByText("Total take-home", { exact: true }).locator("..")).toContainText("$279.00");
  await shot(page, "11-year-report");

  const csvDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: /^Make a CSV of \d{4}$/ }).click();
  const csvPath = test.info().outputPath("year.csv");
  await (await csvDownload).saveAs(csvPath);
  expect(fs.readFileSync(csvPath, "utf8").split("\n")).toHaveLength(2);
});

test("after the site moves, an old Home Screen app still opens its shifts and explains the move", async ({ page, context, browserName, baseURL }) => {
  test.skip(browserName === "webkit", "Playwright runs this site's service worker only in Chromium");
  // An iPhone Home Screen app: navigator.standalone is true there.
  await page.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true, configurable: true }));
  await setUp(page);
  await startShift(page, { hours: "6", tips: "180" });
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Total hours entered.")).toBeVisible();
  await waitForSavedCopy(page);

  await moveTheSite(context, baseURL);
  const opened = await page.goto(APP);
  // The network said 404. The page came from the copy the worker saved.
  expect(opened?.fromServiceWorker()).toBe(true);
  expect(opened?.status()).toBe(200);
  await expect(page.getByText("Apron Pocket has a new address")).toBeVisible();
  await expect(page.getByText(`127.0.0.1:4173${NEXT}`, { exact: true })).toBeVisible();
  await expect(page.getByText("Latest shift")).toBeVisible();
  expect(await savedShiftCount(page)).toBe(1);
  await shot(page, "12-moved-home-screen-app");

  const backupDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save a backup for the new app", exact: true }).click();
  expect((await backupDownload).suggestedFilename()).toMatch(/\.json$/);
  await expect(page.getByText("Backup downloaded.")).toBeVisible();
});

test("after the site moves, a browser tab on the old address goes to the new one", async ({ page, context, browserName, baseURL }) => {
  test.skip(browserName === "webkit", "Playwright runs this site's service worker only in Chromium");
  await setUp(page);
  await waitForSavedCopy(page);

  await moveTheSite(context, baseURL);
  await page.goto(`${APP}settings`);
  // Same host, so the same browser storage: the tab only needs the new address.
  await page.waitForURL(`**${NEXT}settings`);
  await expect(page.getByText("Apron Pocket at its new address")).toBeVisible();
});
