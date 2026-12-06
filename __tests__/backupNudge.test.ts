import { backupNudge, lastBackupLabel } from "../src/calc/backupNudge";
import { createMemoryWebDatabase } from "../src/db/webStore";
import { markBackedUp, readLastBackup } from "../src/repo/backupState";
import { deleteAllData } from "../src/repo/webRepository";

describe("backup reminder on the web copy", () => {
  test("nothing to say before the first shift", () => {
    expect(backupNudge({ lastBackup: null, today: "2026-12-05", hasShifts: false })).toBeNull();
  });

  test("asks for a first backup once there are shifts", () => {
    expect(backupNudge({ lastBackup: null, today: "2026-12-05", hasShifts: true })).toMatch(/^No backup yet/);
  });

  test("quiet for two weeks after a backup, then asks again", () => {
    expect(backupNudge({ lastBackup: "2026-11-22", today: "2026-12-05", hasShifts: true })).toBeNull();
    expect(backupNudge({ lastBackup: "2026-11-21", today: "2026-12-05", hasShifts: true })).toBe(
      "Last backup was Nov 21, 2026. Save a fresh one so newer shifts have a copy too.",
    );
  });

  test("Settings says when the last backup was", () => {
    expect(lastBackupLabel("2026-12-05")).toBe("Last backup: Dec 5, 2026.");
    expect(lastBackupLabel(null)).toBe("No backup saved from this device yet.");
  });

  test("the date is kept on the device and cleared by Delete everything", async () => {
    const db = createMemoryWebDatabase();
    expect(await readLastBackup(db)).toBeNull();
    await markBackedUp(db, "2026-12-05");
    expect(await readLastBackup(db)).toBe("2026-12-05");
    await deleteAllData(db);
    expect(await readLastBackup(db)).toBeNull();
  });
});
