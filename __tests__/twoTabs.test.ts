import { getBudget, saveBudget } from "../src/repo/budget";
import { computeShift } from "../src/calc/shift";
import { openStoredWebDatabase, type LedgerStore } from "../src/db/webStore";
import type { ShiftWrite } from "../src/repo/repository";
import * as web from "../src/repo/webRepository";

/** One saved document shared by every "tab", the way IndexedDB is shared by tabs of one site. */
function sharedStore(): LedgerStore & { doc: () => string | null } {
  let doc: string | null = null;
  return {
    doc: () => doc,
    async load() {
      return doc;
    },
    async transact(change) {
      doc = change(doc);
    },
  };
}

function shiftOn(profileId: string, roleId: string, date: string, tipsCents: number): ShiftWrite {
  const snapshot = computeShift({
    durationMinutes: 300,
    wageCents: 1650,
    tipsMode: "total",
    tipsTotalCents: tipsCents,
    cashTipsCents: null,
    cardTipsCents: null,
    salesCents: null,
    tipShareMode: "none",
    tipShareTotalCents: null,
    tipShareLines: [],
    tipOutLines: [],
    settlement: "cash",
  });
  return {
    profileId,
    roleId,
    roleName: "Server",
    shiftDate: date,
    hoursMode: "duration",
    startMinutes: null,
    endMinutes: null,
    wageCents: 1650,
    saveUsualWage: false,
    tipsMode: "total",
    tipsTotalCents: tipsCents,
    cashTipsCents: null,
    cardTipsCents: null,
    salesCents: null,
    tipShareMode: "none",
    mealOverride: null,
    doubleOverride: null,
    tipOutSettlement: "cash",
    notes: null,
    saveUsualTipOut: false,
    usualTipOut: [],
    snapshot,
    tipShareLines: [],
  };
}

async function twoTabs() {
  const store = sharedStore();
  const first = await openStoredWebDatabase(store);
  const profileId = await web.createProfile(first, { name: "Night", wageCents: 1650, weekStartsOn: 3, usualRoleName: "Server" });
  const server = (await web.listRoles(first, profileId)).find((role) => role.name === "Server")!;
  const second = await openStoredWebDatabase(store);
  return { store, first, second, profileId, serverId: server.id };
}

describe("two open copies of the web app", () => {
  test("a shift saved in an older tab no longer erases one saved in a newer tab", async () => {
    const { store, first, second, profileId, serverId } = await twoTabs();
    await first.update((state) => state); // the first tab stays open on old data
    await web.saveNewShift(second, shiftOn(profileId, serverId, "2026-12-04", 18000));
    await web.saveNewShift(first, shiftOn(profileId, serverId, "2026-12-05", 9000));

    const reopened = await openStoredWebDatabase(store);
    const dates = (await web.listShifts(reopened, profileId)).map((shift) => shift.shiftDate);
    expect(dates).toEqual(["2026-12-05", "2026-12-04"]);
  });

  test("the tab that saved last now shows both shifts", async () => {
    const { first, second, profileId, serverId } = await twoTabs();
    await web.saveNewShift(second, shiftOn(profileId, serverId, "2026-12-04", 18000));
    await web.saveNewShift(first, shiftOn(profileId, serverId, "2026-12-05", 9000));
    expect(await web.countShifts(first, profileId)).toBe(2);
  });

  test("a change the ledger refuses writes nothing", async () => {
    const { store, second, profileId } = await twoTabs();
    const before = store.doc();
    await expect(
      web.createRole(second, { profileId, name: "server", posture: "tips_out", defaultWageCents: null, tipOutSettlement: "cash", tipOutDefaults: [] }),
    ).rejects.toThrow(/unique/i);
    expect(store.doc()).toBe(before);
  });

  test("editing a shift another tab deleted fails instead of bringing it back", async () => {
    const { store, first, second, profileId, serverId } = await twoTabs();
    const id = await web.saveNewShift(first, shiftOn(profileId, serverId, "2026-12-04", 18000));
    const stale = await openStoredWebDatabase(store);
    await web.deleteShift(second, id);
    await expect(web.updateShift(stale, id, shiftOn(profileId, serverId, "2026-12-04", 20000))).rejects.toThrow(/gone/);
    expect(await web.countShifts(await openStoredWebDatabase(store), profileId)).toBe(0);
  });
});

test("a failed read never replaces a damaged ledger with an empty one", async () => {
  const store = sharedStore();
  const db = await openStoredWebDatabase(store);
  await store.transact(() => "{broken");
  await expect(openStoredWebDatabase(store)).rejects.toThrow(/could not be read/);
  await expect(db.update((draft) => { draft.kv.appearance = "dark"; })).rejects.toThrow(/could not be read/);
  expect(store.doc()).toBe("{broken");
});

test("an older budget draft cannot erase a bill saved in another tab", async () => {
  const { first, second, profileId, store } = await twoTabs();
  const initial = await getBudget(first, profileId);
  const stale = await getBudget(second, profileId);
  await saveBudget(first, { ...initial, bills: [
    { id: "rent", name: "Rent", amountCents: 95000, frequency: "monthly", dueDay: 1, dueMonth: null, sinking: false },
  ] }, initial);
  const before = store.doc();
  await expect(saveBudget(second, { ...stale, floorCents: 17000 }, stale)).rejects.toThrow(/another tab/);
  expect(store.doc()).toBe(before);
  await second.refresh?.();
  const latest = await getBudget(second, profileId);
  await saveBudget(second, { ...latest, floorCents: 17000 }, latest);
  expect(await getBudget(second, profileId)).toMatchObject({ floorCents: 17000, bills: [{ id: "rent" }] });
});
