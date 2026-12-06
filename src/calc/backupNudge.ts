import { daysInclusive, formatLongDate, isCivilDate } from "./dates";

/** How long a browser copy goes without a backup before Home mentions it. */
export const BACKUP_NUDGE_DAYS = 14;

/**
 * The line Home shows when the shifts in this browser have no recent copy anywhere else,
 * or null when there is nothing to say. Pure, so the wording is tested.
 */
export function backupNudge(input: { lastBackup: string | null; today: string; hasShifts: boolean }): string | null {
  if (!input.hasShifts) return null;
  if (!input.lastBackup || !isCivilDate(input.lastBackup)) {
    return "No backup yet. Your shifts live only in this browser, so a backup file is the only other copy.";
  }
  const days = daysInclusive(input.lastBackup, input.today) - 1;
  if (days < BACKUP_NUDGE_DAYS) return null;
  return `Last backup was ${formatLongDate(input.lastBackup)}. Save a fresh one so newer shifts have a copy too.`;
}

/** "Last backup: Dec 5, 2026" for Settings, or the never-backed-up line. */
export function lastBackupLabel(lastBackup: string | null): string {
  return lastBackup && isCivilDate(lastBackup) ? `Last backup: ${formatLongDate(lastBackup)}.` : "No backup saved from this device yet.";
}
