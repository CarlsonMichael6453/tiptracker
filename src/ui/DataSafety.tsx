import { useEffect, useState } from "react";
import { Platform, View } from "react-native";
import { backupFilename } from "../calc/backup";
import { backupNudge } from "../calc/backupNudge";
import { todayCivil } from "../calc/dates";
import type { AppDatabase } from "../db/types";
import { exportBackup } from "../repo/backup";
import { markBackedUp, readLastBackup } from "../repo/backupState";
import { homeScreenHintSnoozed, inIosSafariTab, shareOrDownload, snoozeHomeScreenHint } from "../web/browser";
import { Button, Card, Muted } from "./components";
import { Text } from "./text";
import { useTheme } from "./theme";

/**
 * Shown at the top of Home in a Safari tab on an iPhone or iPad. Safari keeps the tab's
 * shifts apart from the Home Screen app's, and can clear a site nobody opened for a week.
 */
export function HomeScreenHint() {
  const { palette } = useTheme();
  const [show, setShow] = useState(() => inIosSafariTab() && !homeScreenHintSnoozed());
  if (Platform.OS !== "web" || !show) return null;
  return (
    <Card style={{ borderColor: palette.accent, borderWidth: 2 }}>
      <Text style={{ color: palette.text, fontSize: 18, fontWeight: "800" }}>Add Apron Pocket to your Home Screen</Text>
      <Muted>
        Tap Share, then Add to Home Screen, and log shifts there. Safari keeps this tab’s shifts separate from the Home Screen
        app, and it can clear sites you haven’t opened in a week.
      </Muted>
      <Muted>Already logged shifts here? Save a backup in Settings, then restore it in the Home Screen app.</Muted>
      <Button
        label="Not now"
        kind="secondary"
        onPress={() => {
          snoozeHomeScreenHint();
          setShow(false);
        }}
      />
    </Card>
  );
}

/** A reminder on Home when the browser copy has no backup, or none in two weeks. Web only. */
export function BackupNudge({ db, hasShifts, refreshKey }: { db: AppDatabase; hasShifts: boolean; refreshKey: number }) {
  const { palette } = useTheme();
  const [lastBackup, setLastBackup] = useState<string | null | undefined>(undefined);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    if (Platform.OS !== "web") return;
    let live = true;
    void readLastBackup(db).then((value) => {
      if (live) setLastBackup(value);
    });
    return () => {
      live = false;
    };
  }, [db, refreshKey]);

  if (Platform.OS !== "web") return null;
  if (done) return <Muted>{done}</Muted>;
  const line = lastBackup === undefined ? null : backupNudge({ lastBackup, today: todayCivil(), hasShifts });
  if (!line) return null;

  async function backUp() {
    const result = await shareOrDownload(await exportBackup(db), backupFilename(), "application/json;charset=utf-8");
    if (result !== "shared" && result !== "downloaded") return;
    const today = todayCivil();
    await markBackedUp(db, today);
    setLastBackup(today);
    setDone(result === "shared" ? "Backup saved. Keep it somewhere other than this phone, like Files or your email." : "Backup downloaded.");
  }

  return (
    <Card>
      <Text style={{ color: palette.text, fontSize: 16, fontWeight: "700" }}>Back up your shifts</Text>
      <Muted>{line}</Muted>
      <View>
        <Button label="Save a backup" kind="secondary" onPress={() => void backUp()} />
      </View>
    </Card>
  );
}
