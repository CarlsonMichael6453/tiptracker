// Temporary (claude/live-check only). Before the repository rename, two browser profiles
// open the live site at the old address, log a shift, and keep the offline copy:
// one acts as an iPhone Home Screen app, the other as a browser tab.
import { chromium, devices } from "@playwright/test";
import fs from "node:fs";

const SITE = "https://carlsonmichael6453.github.io";
const OLD = "/tiptracker/";

async function prepare(dir, homeScreenApp) {
  const context = await chromium.launchPersistentContext(dir, { ...devices["iPhone 13"] });
  if (homeScreenApp) await context.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true, configurable: true }));
  const page = context.pages()[0] ?? (await context.newPage());
  await page.goto(SITE + OLD);
  await page.getByRole("button", { name: "Skip", exact: true }).click();
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("Live check");
  await page.getByRole("button", { name: "Server", exact: true }).click();
  await page.getByRole("textbox", { name: "Hourly wage", exact: true }).fill("16.50");
  await page.getByRole("button", { name: "That's me", exact: true }).click();
  await page.getByRole("button", { name: "Log shift", exact: true }).click();
  await page.getByRole("textbox", { name: "Hours", exact: true }).fill("6");
  await page.getByRole("textbox", { name: "Guest tips", exact: true }).fill("180");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByText("Total hours entered.").waitFor({ timeout: 20_000 });
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  let saved = false;
  for (let i = 0; i < 30 && !saved; i++) {
    saved = await page.evaluate(async (app) => {
      for (const key of await caches.keys()) if (await (await caches.open(key)).match(app)) return true;
      return false;
    }, OLD);
    if (!saved) await page.waitForTimeout(1_000);
  }
  if (!saved) throw new Error("The offline copy was never saved");
  const build = await page.evaluate(() => localStorage.getItem("tiptracker.build"));
  const names = await page.evaluate(async () => caches.keys());
  console.log(`${homeScreenApp ? "Home Screen app" : "browser tab"}: ready on build ${build}; caches: ${names.join(", ")}`);
  await context.close();
  return build;
}

const build = await prepare("/tmp/pw/profile-home", true);
await prepare("/tmp/pw/profile-tab", false);
fs.writeFileSync("/tmp/pw/before.json", JSON.stringify({ build }));
