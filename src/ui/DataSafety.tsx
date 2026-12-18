import { useEffect, useState } from "react";
import { Platform, View } from "react-native";
import { backupFilename } from "../calc/backup";
import { backupNudge } from "../calc/backupNudge";
import { todayCivil } from "../calc/dates";
import type { AppDatabase } from "../db/types";
import { exportBackup } from "../repo/backup";
import { markBackedUp, readLastBackup } from "../repo/backupState";
import { moveAction, movedPath, newAddressReady, NEXT_BASE, SITE_BASE, type MoveAction } from "../web/address";
import { homeScreenHintSnoozed, inIosSafariTab, runningFromHomeScreen, shareOrDownload, snoozeHomeScreenHint } from "../web/browser";
import { Button, Card, Muted } from "./components";
import { Text } from "./text";
import { useTheme } from "./theme";

/** Hands the person a backup file and records the date. Returns what to tell them, or null if they backed out. */
async function saveBackupFile(db: AppDatabase): Promise<string | null> {
  const today = todayCivil();
  const result = await shareOrDownload(await exportBackup(db, today), backupFilename(), "application/json;charset=utf-8");
  if (result !== "shared" && result !== "downloaded") return null;
  await markBackedUp(db, today);
  return result === "shared" ? "Backup saved. Keep a private copy outside this app." : "Backup downloaded.";
}

let moveCheck: Promise<MoveAction> | null = null;

/** The build this page is running. The boot script in public/index.html writes it on every load. */
function runningBuild(): string | null {
  try {
    return localStorage.getItem("tiptracker.build");
  } catch (error) {
    return null;
  }
}

/**
 * Once per page load: has the site moved away from the address this copy runs at? The old
 * address answers 404 for version.json once nothing is published there. Web only.
 */
function checkMove(): Promise<MoveAction> {
  if (moveCheck) return moveCheck;
  moveCheck = (async (): Promise<MoveAction> => {
    if (Platform.OS !== "web" || NEXT_BASE == null || typeof fetch !== "function") return "stay";
    try {
      const here = await fetch(`${SITE_BASE}version.json?t=${Date.now()}`, { cache: "no-store" });
      if (here.status !== 404) return "stay";
      const there = await fetch(`${NEXT_BASE}version.json?t=${Date.now()}`, { cache: "no-store" });
      const thereBuild = there.ok ? ((await there.json().catch(() => null)) as { build?: string } | null)?.build : null;
      const ready = newAddressReady({ ok: there.ok, build: thereBuild }, runningBuild());
      return moveAction({ hereStatus: here.status, thereOk: ready, homeScreenApp: runningFromHomeScreen() });
    } catch (error) {
      return "stay";
    }
  })();
  return moveCheck;
}

/**
 * Mounted once at the root. A browser tab still showing the old address after the move goes
 * to the same screen at the new one, where the same shifts already are.
 */
export function MoveRedirect() {
  useEffect(() => {
    if (Platform.OS !== "web") return;
    void checkMove().then((action) => {
      if (action !== "go") return;
      const target = movedPath(window.location.pathname);
      if (target) window.location.replace(target);
    });
  }, []);
  return null;
}

/**
 * Top of Home in a Home Screen app that still opens from the old address after the move.
 * That app keeps its own storage, so the shifts only reach the new address through a backup.
 */
export function MovedNotice({ db }: { db: AppDatabase }) {
  const { palette } = useTheme();
  const [action, setAction] = useState<MoveAction>("stay");
  const [message, setMessage] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (Platform.OS !== "web") return;
    let live = true;
    void checkMove().then((next) => {
      if (live) setAction(next);
    });
    return () => {
      live = false;
    };
  }, []);

  if (Platform.OS !== "web" || action !== "explain" || NEXT_BASE == null) return null;
  const href = `${window.location.origin}${NEXT_BASE}`;
  const address = `${window.location.host}${NEXT_BASE}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(href);
      setCopied(true);
    } catch (error) {
      setMessage(`Copying didn’t work here. Type ${address} into Safari instead.`);
    }
  }

  return (
    <Card style={{ borderColor: palette.accent, borderWidth: 2 }}>
      <Text style={{ color: palette.text, fontSize: 18, fontWeight: "800" }}>Apron Pocket has a new address</Text>
      <Muted>This Home Screen app still has your shifts, but it won’t get updates. To bring everything over:</Muted>
      <Muted>1. Save a backup here. The unencrypted file can include all profiles and pay-stub photos. Keep it private.</Muted>
      <Muted>
        2. In Safari, go to{" "}
        <Text selectable style={{ color: palette.text, fontWeight: "700" }}>
          {address}
        </Text>{" "}
        and add it to your Home Screen.
      </Muted>
      <Muted>3. Open the new app, go to Settings, and tap Restore from backup.</Muted>
      <Muted>Once the new app shows your shifts, you can delete this one.</Muted>
      <Button
        label="Save a backup for the new app"
        onPress={() =>
          void saveBackupFile(db).then((saved) => {
            if (saved) setMessage(saved);
          })
        }
      />
      <Button label={copied ? "Address copied" : "Copy the new address"} kind="secondary" onPress={() => void copy()} />
      {message ? <Muted>{message}</Muted> : null}
    </Card>
  );
}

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
    const saved = await saveBackupFile(db);
    if (!saved) return;
    setLastBackup(todayCivil());
    setDone(saved);
  }

  return (
    <Card>
      <Text style={{ color: palette.text, fontSize: 16, fontWeight: "700" }}>Back up your shifts</Text>
      <Muted>{line}</Muted>
      <Muted>The unencrypted file includes every profile and any saved pay-stub photos. Keep it private.</Muted>
      <View>
        <Button label="Save a backup" kind="secondary" onPress={() => void backUp()} />
      </View>
    </Card>
  );
}
