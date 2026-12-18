import { isCivilDate } from "../calc/dates";
import type { GoalEntry, GoalEntryKind, GoalHorizon, GoalStatus, Profile, SavingsGoal } from "../domain/types";
import { resolveGoalStyle } from "../calc/goalStyle";
import { parseAppearance } from "../ui/appearance";
import { emptyWebState, type WebDatabase, type WebState } from "./types";

// Storage names keep the original "tiptracker" id on purpose: renaming them would hide shifts already saved in a browser.
const IDB_NAME = "tiptracker";
const IDB_STORE = "ledger";
const IDB_KEY = "state";
const LS_KEY = "tiptracker.v1";

/**
 * Where a browser keeps the ledger: one JSON document under one key.
 * Exported so tests can stand in for IndexedDB.
 */
export type LedgerStore = {
  /** The stored document, or null when nothing has been saved. */
  load(): Promise<string | null>;
  /**
   * Reads the stored document and writes the next one in a single step, so two open
   * copies of the app (two tabs) can't overwrite each other's changes. `change` runs
   * synchronously. When it throws, nothing is written and the error comes back.
   */
  transact(change: (stored: string | null) => string): Promise<void>;
};

export function createMemoryWebDatabase(initial?: WebState): WebDatabase {
  return createQueuedDatabase(initial ?? emptyWebState(), null);
}

export async function openWebDatabase(): Promise<WebDatabase> {
  return openStoredWebDatabase(browserLedgerStore());
}

/** A ledger kept in `store`. The browser build passes IndexedDB; tests pass a shared in-memory store to act as two tabs. */
export async function openStoredWebDatabase(store: LedgerStore): Promise<WebDatabase> {
  return createQueuedDatabase(readable(await store.load()) ?? emptyWebState(), store);
}

function createQueuedDatabase(initial: WebState, store: LedgerStore | null): WebDatabase {
  let memory = initial;
  let queue = Promise.resolve();
  const enqueue = <T>(work: () => Promise<T>): Promise<T> => {
    const run = queue.then(work, work);
    queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  };
  return {
    kind: "web",
    async refresh() {
      if (!store) return;
      await enqueue(async () => { memory = readable(await store.load()) ?? emptyWebState(); });
    },
    read(fn) {
      return enqueue(async () => fn(structuredClone(memory)));
    },
    update<T>(fn: (state: WebState) => T) {
      return enqueue(async () => {
        const outcome: { state: WebState; result?: T } = { state: memory };
        const change = (stored: string | null): string => {
          // Start from what is saved now, not from what this copy loaded: another tab may have
          // logged a shift since. Before, the older tab wrote its whole copy back and erased it.
          const draft = structuredClone(readable(stored) ?? memory);
          outcome.result = fn(draft);
          outcome.state = draft;
          return JSON.stringify(draft);
        };
        if (store) await store.transact(change);
        else change(null);
        memory = outcome.state;
        const result = outcome.result as T;
        return result === undefined ? result : structuredClone(result);
      });
    },
  };
}

/** Missing and unreadable are different. Never overwrite a damaged ledger with an empty one. */
function readable(json: string | null): WebState | null {
  if (json == null) return null;
  try {
    return parseState(json);
  } catch {
    throw new Error("Your saved shifts could not be read. Keep your browser data and retry.");
  }
}

function browserLedgerStore(): LedgerStore {
  // Stick to one backend per session. A failed IndexedDB write must not appear
  // to succeed in a fallback that will be ignored when the app opens again.
  let localOnly = false;
  return {
    async load() {
      // A temporary error or upgrade block can conceal a newer ledger.
      // Wait for the user to retry instead of opening a stale copy.
      localOnly = typeof indexedDB === "undefined";
      if (localOnly) return globalThis.localStorage.getItem(LS_KEY);
      const document = await idbGet();
      if (document !== null) return document;
      // Older versions used localStorage. The next successful transaction
      // will migrate its contents to IndexedDB.
      try {
        return globalThis.localStorage.getItem(LS_KEY);
      } catch {
        return null;
      }
    },
    async transact(change) {
      if (localOnly) {
        globalThis.localStorage.setItem(LS_KEY, change(globalThis.localStorage.getItem(LS_KEY)));
        return;
      }
      await idbTransact(change);
    },
  };
}

function normalizeProfile(profile: Profile): Profile {
  const goal = profile.weeklyGoalCents;
  const celebrated = profile.tipJarCelebratedWeek;
  return {
    ...profile,
    appearance: parseAppearance(profile.appearance),
    weeklyGoalCents: typeof goal === "number" && Number.isInteger(goal) && goal > 0 ? goal : null,
    showTipJar: profile.showTipJar === false ? false : true,
    goalIndicator: resolveGoalStyle(profile.goalIndicator, profile.showTipJar !== false),
    tipJarCelebratedWeek: typeof celebrated === "string" && isCivilDate(celebrated) ? celebrated : null,
    payPeriodStartsOn: profile.payPeriodStartsOn >= 0 && profile.payPeriodStartsOn <= 6 ? profile.payPeriodStartsOn : 5,
    payPeriodWeeks: profile.payPeriodWeeks === 2 ? 2 : 1,
  };
}

function normalizeGoal(raw: SavingsGoal): SavingsGoal | null {
  if (!raw || typeof raw.id !== "string" || typeof raw.profileId !== "string") return null;
  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  if (!name || typeof raw.targetCents !== "number" || raw.targetCents <= 0) return null;
  const horizon: GoalHorizon = raw.horizon === "long" ? "long" : "short";
  const status: GoalStatus = raw.status === "complete" || raw.status === "archived" ? raw.status : "active";
  return {
    id: raw.id,
    profileId: raw.profileId,
    name: name.slice(0, 40),
    targetCents: raw.targetCents,
    targetDate: typeof raw.targetDate === "string" && isCivilDate(raw.targetDate) ? raw.targetDate : null,
    horizon,
    weeklySetAsideCents: typeof raw.weeklySetAsideCents === "number" && raw.weeklySetAsideCents > 0 ? Math.round(raw.weeklySetAsideCents) : 0,
    savedCents: typeof raw.savedCents === "number" && raw.savedCents > 0 ? Math.round(raw.savedCents) : 0,
    status,
    celebrated: raw.celebrated === true,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
  };
}

function normalizeEntry(raw: GoalEntry): GoalEntry | null {
  if (!raw || typeof raw.id !== "string" || typeof raw.goalId !== "string") return null;
  const kinds: GoalEntryKind[] = ["set_aside", "add", "withdraw", "adjust", "skip"];
  if (!kinds.includes(raw.kind) || typeof raw.amountCents !== "number") return null;
  return {
    id: raw.id,
    goalId: raw.goalId,
    kind: raw.kind,
    amountCents: Math.round(raw.amountCents),
    weekStart: typeof raw.weekStart === "string" && isCivilDate(raw.weekStart) ? raw.weekStart : null,
    createdAt: raw.createdAt,
  };
}

function parseState(json: string): WebState {
  const data = JSON.parse(json) as Partial<WebState>;
  if (!data || !Array.isArray(data.profiles) || !Array.isArray(data.roles) || !Array.isArray(data.shifts)) {
    throw new Error("Invalid ledger");
  }
  for (const key of ["goals", "goalEntries", "payStubs", "budgets"] as const) {
    if (key in data && !Array.isArray(data[key])) throw new Error("Invalid ledger collection");
  }
  if ("kv" in data && (!data.kv || typeof data.kv !== "object" || Array.isArray(data.kv))) throw new Error("Invalid ledger settings");
  return {
    profiles: data.profiles.map((profile) => normalizeProfile(profile)),
    roles: data.roles,
    shifts: data.shifts,
    goals: Array.isArray(data.goals) ? data.goals.map(normalizeGoal).filter((goal): goal is SavingsGoal => goal != null) : [],
    goalEntries: Array.isArray(data.goalEntries) ? data.goalEntries.map(normalizeEntry).filter((entry): entry is GoalEntry => entry != null) : [],
    payStubs: Array.isArray(data.payStubs) ? data.payStubs : [],
    budgets: Array.isArray(data.budgets) ? data.budgets : [],
    kv: data.kv && typeof data.kv === "object" ? data.kv : {},
  };
}

function idbOpen(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is not available"));
      return;
    }
    const request = indexedDB.open(IDB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(IDB_STORE)) {
        request.result.createObjectStore(IDB_STORE);
      }
    };
    let blocked = false;
    request.onblocked = () => {
      blocked = true;
      reject(new Error("Another tab is blocking access to your shifts."));
    };
    request.onsuccess = () => {
      if (blocked) request.result.close();
      else resolve(request.result);
    };
    request.onerror = () => reject(request.error ?? new Error("Could not open browser storage"));
  });
}

async function idbGet(): Promise<string | null> {
  const db = await idbOpen();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readonly");
      const request = tx.objectStore(IDB_STORE).get(IDB_KEY);
      request.onsuccess = () => {
        if (request.result !== undefined && typeof request.result !== "string") {
          reject(new Error("Your saved shifts could not be read. Keep your browser data and retry."));
        } else resolve(request.result ?? null);
      };
      request.onerror = () => reject(request.error);
      tx.onabort = () => reject(tx.error ?? new Error("Could not read your shifts."));
    });
  } finally {
    db.close();
  }
}

/**
 * Reads the stored document and puts the changed one back inside one readwrite
 * transaction. IndexedDB runs readwrite transactions on a store one at a time,
 * so a save in another tab can't land between the read and the write.
 */
async function idbTransact(change: (stored: string | null) => string): Promise<void> {
  const db = await idbOpen();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readwrite");
      const objects = tx.objectStore(IDB_STORE);
      let refused: unknown = null;
      const request = objects.get(IDB_KEY);
      request.onsuccess = () => {
        try {
          if (request.result !== undefined && typeof request.result !== "string") throw new Error("Unreadable ledger");
          objects.put(change(request.result ?? null), IDB_KEY);
        } catch (error) {
          refused = error;
          tx.abort();
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(refused ?? tx.error ?? new Error("Browser storage write failed"));
      tx.onabort = () => reject(refused ?? tx.error ?? new Error("Browser storage write was aborted"));
    });
  } finally {
    db.close();
  }
}
