import { requestPersistentStorage } from "../web/browser";
import type { AppDatabase } from "./types";
import { openWebDatabase } from "./webStore";

export function nowIso(): string {
  return new Date().toISOString();
}

/**
 * Web entry. Native builds use SQLite in database.ts. This file is what
 * Metro loads for the browser, including the GitHub Pages copy.
 */
export function openDatabase(): Promise<AppDatabase> {
  // Shifts live only in this browser, so ask it not to clear them when space runs low.
  requestPersistentStorage();
  return openWebDatabase();
}
