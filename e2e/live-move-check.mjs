// Temporary (claude/live-check only). Waits for the live site to move from /tiptracker/ to
// /apron-pocket/, then opens both profiles from live-move-setup.mjs at the old address.
import { chromium, devices } from "@playwright/test";
import fs from "node:fs";

const SITE = "https://carlsonmichael6453.github.io";
const OLD = "/tiptracker/";
const NEW = "/apron-pocket/";
const before = JSON.parse(fs.readFileSync("/tmp/pw/before.json", "utf8")).build;
const failures = [];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const shot = (page, name) => page.screenshot({ path: `/tmp/pw/shots/${name}.jpg`, type: "jpeg", quality: 70, scale: "css" });

async function get(url) {
  try {
    const response = await fetch(url, { cache: "no-store" });
    return { status: response.status, body: response.ok ? await response.text() : "" };
  } catch (error) {
    return { status: 0, body: String(error) };
  }
}

// 1. Wait for the move: nothing at the old address, a new build at the new one.
const started = Date.now();
let after = null;
for (;;) {
  const here = await get(`${SITE}${OLD}version.json?t=${Date.now()}`);
  const there = await get(`${SITE}${NEW}version.json?t=${Date.now()}`);
  let build = null;
  try {
    build = JSON.parse(there.body).build;
  } catch (error) {}
  console.log(`${new Date().toISOString()} old ${here.status} | new ${there.status} ${build ?? ""}`);
  if (here.status === 404 && there.status === 200 && build && build !== before) {
    after = build;
    break;
  }
  if (Date.now() - started > 300 * 60_000) throw new Error("The move never showed up");
  await sleep(20_000);
}

// 2. The Home Screen app from the old address.
{
  const context = await chromium.launchPersistentContext("/tmp/pw/profile-home", { ...devices["iPhone 13"], acceptDownloads: true });
  await context.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true, configurable: true }));
  const page = context.pages()[0] ?? (await context.newPage());
  let card = false;
  for (let attempt = 0; attempt < 12 && !card; attempt++) {
    const opened = await page.goto(SITE + OLD);
    console.log(`old icon: status ${opened?.status()}, from the worker ${opened?.fromServiceWorker()}`);
    card = await page.getByText("Apron Pocket has a new address").waitFor({ timeout: 15_000 }).then(() => true, () => false);
    if (!card) await sleep(20_000);
  }
  const shift = await page.getByText("Latest shift").waitFor({ timeout: 10_000 }).then(() => true, () => false);
  await shot(page, "live-1-old-home-screen-app");
  if (!card) failures.push("The old Home Screen app never showed the new-address card.");
  if (!shift) failures.push("The old Home Screen app no longer shows its shift.");
  if (card) {
    const download = page.waitForEvent("download", { timeout: 15_000 }).catch(() => null);
    await page.getByRole("button", { name: "Save a backup for the new app", exact: true }).click();
    const file = await download;
    console.log(`backup from the old icon: ${file ? file.suggestedFilename() : "none"}`);
    if (!file) failures.push("Save a backup for the new app gave no file.");
  }
  await context.close();
}

// 3. A browser tab still on the old address.
{
  const context = await chromium.launchPersistentContext("/tmp/pw/profile-tab", { ...devices["iPhone 13"] });
  const page = context.pages()[0] ?? (await context.newPage());
  await page.goto(`${SITE}${OLD}history`);
  const moved = await page.waitForURL(`**${NEW}history**`, { timeout: 90_000 }).then(() => true, () => false);
  console.log(`tab ended at ${page.url()}`);
  if (!moved) failures.push("The browser tab stayed on the old address.");
  await page.goto(SITE + NEW);
  const shift = await page.getByText("Latest shift").waitFor({ timeout: 30_000 }).then(() => true, () => false);
  await shot(page, "live-2-tab-at-new-address");
  if (!shift) failures.push("The new address doesn't show the tab's shift.");
  await context.close();
}

// 4. A first visit at the new address.
{
  const browser = await chromium.launch();
  const context = await browser.newContext({ ...devices["iPhone 13"] });
  const page = await context.newPage();
  await page.goto(SITE + NEW);
  const welcome = await page.getByRole("button", { name: "Skip", exact: true }).waitFor({ timeout: 30_000 }).then(() => true, () => false);
  await shot(page, "live-3-first-visit-new-address");
  if (!welcome) failures.push("A first visit to the new address doesn't reach the welcome screen.");
  const manifest = await get(`${SITE}${NEW}manifest.webmanifest`);
  console.log(`manifest at the new address: ${manifest.status} ${manifest.body.slice(0, 160).replace(/\s+/g, " ")}`);
  await browser.close();
}

console.log(`moved from build ${before} to ${after}`);
if (failures.length) {
  console.log(`FAILED\n${failures.join("\n")}`);
  process.exit(1);
}
console.log("ALL GOOD");
