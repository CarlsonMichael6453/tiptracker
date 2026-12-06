import { isCivilDate } from "../calc/dates";
import { isWebDatabase, type AppDatabase } from "../db/types";

/** Civil date of the last backup file this device saved or shared. */
export const LAST_BACKUP_KEY = "last_backup_on";

export async function readLastBackup(db: AppDatabase): Promise<string | null> {
  const value = isWebDatabase(db)
    ? await db.read((state) => state.kv[LAST_BACKUP_KEY] ?? null)
    : (await db.getFirstAsync<{ value: string }>("SELECT value FROM app_kv WHERE key = ?", LAST_BACKUP_KEY))?.value ?? null;
  return value && isCivilDate(value) ? value : null;
}

export async function markBackedUp(db: AppDatabase, today: string): Promise<void> {
  if (isWebDatabase(db)) {
    await db.update((state) => {
      state.kv[LAST_BACKUP_KEY] = today;
    });
    return;
  }
  await db.runAsync(
    "INSERT INTO app_kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    LAST_BACKUP_KEY,
    today,
  );
}
