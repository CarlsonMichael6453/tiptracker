// Phone-size checks of the built web copy, in Chromium and WebKit (Safari's engine).
// Each test starts from an empty browser, the way a new visitor does.
import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const APP = "/tiptracker/";
const shots = path.join(path.dirname(fileURLToPath(import.meta.url)), "output", "shots");
fs.mkdirSync(shots, { recursive: true });

async function shot(page, name) {
  await page.screenshot({ path: path.join(shots, `${test.info().project.name}-${name}.png`) });
}

/** First visit: Welcome, Skip, Quick intro, then Home. */
async function setUp(page) {
  await page.goto(APP);
  await page.getByRole("button", { name: "Skip", exact: true }).click();
  await page.getByLabel("Name", { exact: true }).fill("Test night");
  await page.getByRole("button", { name: "Server", exact: true }).click();
  await page.getByLabel("Hourly wage", { exact: true }).fill("16.50");
  await page.getByRole("button", { name: "That's me", exact: true }).click();
  await expect(page.getByRole("button", { name: "Log shift", exact: true })).toBeVisible();
}

/** Opens Log shift and types total hours and guest tips. */
async function startShift(page, { hours, tips }) {
  await page.getByRole("button", { name: "Log shift", exact: true }).click();
  await page.getByLabel("Hours", { exact: true }).fill(hours);
  await page.getByLabel("Guest tips", { exact: true }).fill(tips);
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
  await page.getByLabel("Percent", { exact: true }).fill("4");
  await page.getByLabel("Sales", { exact: true }).fill("875");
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
  await page.getByLabel("Hours", { exact: true }).fill("3");

  await pressBack(page);
  await expect(dialog(page)).toContainText("Discard this shift?");
  await shot(page, "05-discard-question");
  await dialog(page).getByRole("button", { name: "Keep editing", exact: true }).click();
  await expect(page.getByLabel("Hours", { exact: true })).toHaveValue("3");

  await pressBack(page);
  await dialog(page).getByRole("button", { name: "Discard", exact: true }).click();
  await expect(page.getByRole("button", { name: "Log shift", exact: true })).toBeVisible();
  expect(await savedShiftCount(page)).toBe(0);
});

test("switching role after typing asks which tip-out to use", async ({ page }) => {
  await setUp(page);
  await page.getByRole("button", { name: "Log shift", exact: true }).click();
  await page.getByLabel("Hourly wage", { exact: true }).fill("18");
  await page.getByRole("button", { name: "Bartender", exact: true }).click();
  await expect(dialog(page)).toContainText("Bartender usually has no tip-out. Use that?");
  await dialog(page).getByRole("button", { name: "Keep mine", exact: true }).click();
  await expect(page.getByLabel("Hourly wage", { exact: true })).toHaveValue("18");
});

test("Budget's tax percent keeps a decimal", async ({ page }) => {
  await setUp(page);
  await page.goto(`${APP}budget`);
  const percent = page.getByLabel("Percent of the week", { exact: true });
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

test("opens with no signal after one visit", async ({ page, context }) => {
  await setUp(page);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await expect
    .poll(() =>
      page.evaluate(async () => {
        for (const key of await caches.keys()) {
          if (await (await caches.open(key)).match("/tiptracker/")) return true;
        }
        return false;
      }),
    )
    .toBe(true);

  await context.setOffline(true);
  await page.goto(APP);
  await expect(page.getByRole("button", { name: "Log shift", exact: true })).toBeVisible();
  await shot(page, "08-offline-home");
  await context.setOffline(false);
});
