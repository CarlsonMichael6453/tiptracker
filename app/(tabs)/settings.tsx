import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Platform, Pressable, View } from "react-native";
import Constants from "expo-constants";
import { formatClock, formatHoursPhrase, formatMoneyInput } from "../../src/calc/format";
import { parseMoney } from "../../src/calc/money";
import { backupFilename, parseBackup } from "../../src/calc/backup";
import { lastBackupLabel } from "../../src/calc/backupNudge";
import { todayCivil } from "../../src/calc/dates";
import { shiftsToCsv } from "../../src/calc/shiftExport";
import type { Role } from "../../src/domain/types";
import { exportBackup, importBackup } from "../../src/repo/backup";
import { markBackedUp, readLastBackup } from "../../src/repo/backupState";
import { shareOrDownload } from "../../src/web/browser";
import {
  countShifts,
  deleteAllShifts,
  deleteProfile,
  listRoles,
  listShifts,
  reorderRoles,
  updateProfile,
} from "../../src/repo/repository";
import { useApp } from "../../src/state/AppState";
import { resolveGoalStyle } from "../../src/calc/goalStyle";
import { AppearancePicker } from "../../src/ui/AppearancePicker";
import { GoalStylePicker } from "../../src/ui/GoalMark";
import { AppearanceType } from "../../src/ui/AppearanceType";
import { Button, Card, ErrorList, Field, Muted, Screen, Title, useScreenScroll, WeekStartPicker } from "../../src/ui/components";
import { ask } from "../../src/ui/dialogs";
import { useWorkingProfile } from "../../src/ui/TourDemo";
import { TourAnchor, useTour } from "../../src/ui/TourLayer";
import {
  APPEARANCE_TOUR_FOCUS_Y,
  appearanceTourScrollAnimated,
  REPLAY_TOUR_LABEL,
  scrollYToWindowTarget,
} from "../../src/welcome/appearanceTour";
import { TOUR_GUEST_ID } from "../../src/welcome/tourDemo";
import { useTheme } from "../../src/ui/theme";
import { useBackgroundMotion } from "../../src/ui/useBackgroundMotion";
import { Text } from "../../src/ui/text";

type Measurable = {
  measureInWindow: (callback: (x: number, y: number, width: number, height: number) => void) => void;
};

export default function Settings() {
  return (
    <Screen tipJar>
      <SettingsContent />
    </Screen>
  );
}

/** Lives inside Screen so useScreenScroll can see the page scroller. */
function SettingsContent() {


  const { db, profiles, reload, setActive, saveProfileAppearance, saveTipJar } = useApp();
  const activeProfile = useWorkingProfile();
  const { palette, appearance } = useTheme();
  const [roles, setRoles] = useState<Role[]>([]);
  const [exportText, setExportText] = useState<string | null>(null);
  const [backupText, setBackupText] = useState<string | null>(null);
  const [pasteText, setPasteText] = useState("");
  const [showPaste, setShowPaste] = useState(false);
  const [backupMessage, setBackupMessage] = useState<string | null>(null);
  const [lastBackup, setLastBackup] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [wage, setWage] = useState("");
  const [weekStartsOn, setWeekStartsOn] = useState(3);
  const [payStartsOn, setPayStartsOn] = useState(5);
  const [payWeeks, setPayWeeks] = useState<1 | 2>(1);
  const [cutoff, setCutoff] = useState(16 * 60);
  const [threshold, setThreshold] = useState(8 * 60);
  const [errors, setErrors] = useState<string[]>([]);
  const version = Constants.expoConfig?.version ?? "1.0.0";
  const scroll = useScreenScroll();
  const { target: tourTarget } = useTour();
  const { reduceMotion } = useBackgroundMotion();
  const fontsColorsRef = useRef<Measurable | null>(null);
  const savedScrollY = useRef<number | null>(null);
  const placeFocus = useRef<() => void>(() => undefined);

  useEffect(() => {
    if (tourTarget !== "appearance") return;
    const scroller = scroll?.current;
    if (savedScrollY.current == null) {
      savedScrollY.current = scroller?.getScrollY?.() ?? 0;
    }
    const animated = appearanceTourScrollAnimated(reduceMotion);
    let locked = false;
    const place = () => {
      const focus = fontsColorsRef.current;
      const current = scroll?.current;
      if (!focus || !current?.getScrollY || locked) return;
      focus.measureInWindow((_x, y, _w, h) => {
        if (h <= 0 || locked) return;
        const currentY = current.getScrollY();
        const nextY = scrollYToWindowTarget(currentY, y, APPEARANCE_TOUR_FOCUS_Y);
        if (Math.abs(y - APPEARANCE_TOUR_FOCUS_Y) <= 8) {
          locked = true;
          return;
        }
        // Skip until the fonts and colors block has been laid out below the focus line.
        if (y < APPEARANCE_TOUR_FOCUS_Y + 40 && currentY < 8) return;
        locked = true;
        current.scrollTo({ y: nextY, animated });
      });
    };
    placeFocus.current = place;
    const timers = [80, 300, 600].map((delay) => setTimeout(place, delay));
    return () => {
      placeFocus.current = () => undefined;
      timers.forEach(clearTimeout);
      const y = savedScrollY.current;
      savedScrollY.current = null;
      if (y != null) {
        scroll?.current?.scrollTo({ y, animated: appearanceTourScrollAnimated(reduceMotion) });
      }
    };
  }, [tourTarget, scroll, reduceMotion]);

  useEffect(() => {
    if (!activeProfile) return;
    setName(activeProfile.name);
    setWage(formatMoneyInput(activeProfile.defaultWageCents));
    setWeekStartsOn(activeProfile.weekStartsOn);
    setPayStartsOn(activeProfile.payPeriodStartsOn);
    setPayWeeks(activeProfile.payPeriodWeeks);
    setCutoff(activeProfile.lunchCutoffMinutes);
    setThreshold(activeProfile.doubleThresholdMinutes);
  }, [activeProfile]);

  const loadRoles = useCallback(async () => {
    if (!db || !activeProfile) return;
    const [nextRoles, backedUp] = await Promise.all([listRoles(db, activeProfile.id), readLastBackup(db)]);
    setRoles(nextRoles);
    setLastBackup(backedUp);
  }, [db, activeProfile]);

  useFocusEffect(
    useCallback(() => {
      void loadRoles();
    }, [loadRoles]),
  );

  if (!activeProfile || !db)
    return (
      <>
        <Title>Settings</Title>
        <Card>
          <Muted>No profile yet, so there is nothing to set. Set up your profile and your roles, backups, and appearance will show up here.</Muted>
          <Button label="Set up my profile" onPress={() => router.push("/onboarding")} />
        </Card>
      </>
    );
  const profile = activeProfile;
  const database = db;

  const saveProfile = async () => {
    if (profile.id === TOUR_GUEST_ID) return;
    const nextErrors: string[] = [];
    const trimmed = name.trim();
    if (trimmed.length < 1 || trimmed.length > 40) nextErrors.push("Enter a name, up to 40 characters.");
    const parsed = parseMoney(wage);
    if (parsed.status !== "ok") nextErrors.push("Enter your hourly wage.");
    setErrors(nextErrors);
    if (nextErrors.length > 0 || parsed.status !== "ok") return;
    await updateProfile(database, profile.id, {
      name: trimmed,
      defaultWageCents: parsed.cents,
      weekStartsOn,
      payPeriodStartsOn: payStartsOn,
      payPeriodWeeks: payWeeks,
      lunchCutoffMinutes: cutoff,
      doubleThresholdMinutes: threshold,
    });
    await reload();
  };

  const confirmDeleteShifts = async () => {
    const count = await countShifts(database, profile.id);
    const yes = await ask({
      title: `Delete all ${count} ${count === 1 ? "shift" : "shifts"} on ${profile.name}?`,
      message: "This can’t be undone.",
      cancel: "Cancel",
      confirm: "Delete shifts",
      destructive: true,
    });
    if (!yes) return;
    await deleteAllShifts(database, profile.id);
    await reload();
  };

  const confirmDeleteProfile = async () => {
    if (profile.id === TOUR_GUEST_ID) return;
    const yes = await ask({
      title: `Delete ${profile.name}, its roles, and its shifts?`,
      message: "This can’t be undone.",
      cancel: "Cancel",
      confirm: "Delete profile",
      destructive: true,
    });
    if (!yes) return;
    await deleteProfile(database, profile.id);
    await reload();
    router.replace("/");
  };

  const saveBackup = async () => {
    setBackupMessage(null);
    const today = todayCivil();
    const json = await exportBackup(database, today);
    const filename = backupFilename();
    const result = await shareOrDownload(json, filename, "application/json;charset=utf-8");
    // A native share sheet can close after cancellation as well as success.
    if (result === "opened" && !(await ask({
      title: "Did you save your backup?",
      message: "Check for the JSON file in your chosen location before marking it saved.",
      confirm: "I saved it",
      cancel: "Not yet",
    }))) return;
    if (result === "unavailable") {
      setBackupText(json);
      return;
    }
    setBackupText(null);
    if (result === "cancelled") return;
    await markBackedUp(database, today);
    setLastBackup(today);
    setBackupMessage(
      result === "shared" || result === "opened" ? `Saved ${filename}. Keep it in a private location.` : `Downloaded ${filename}.`,
    );
  };

  const makeCsv = async () => {
    const csv = shiftsToCsv(await listShifts(database, profile.id));
    const result = await shareOrDownload(csv, csvFilename(profile.name), "text/csv;charset=utf-8");
    // Allow copying if sharing is unavailable.
    setExportText(result === "unavailable" ? csv : null);
  };

  const applyBackup = async (json: string) => {
    setBackupMessage(null);
    const parsed = parseBackup(json);
    if (!parsed.ok) {
      setBackupMessage(parsed.error);
      return;
    }
    confirmReplaceWithBackup(parsed.backup, () => {
      void importBackup(database, json).then(async (result) => {
        if (!result.ok) {
          setBackupMessage(result.error);
          return;
        }
        setPasteText("");
        setShowPaste(false);
        setBackupText(null);
        setBackupMessage("Backup restored.");
        await reload();
        setLastBackup(await readLastBackup(database));
      }).catch(() => setBackupMessage("Could not finish restoring. Check your saved shifts before trying again."));
    });
  };

  const startRestore = () => {
    setBackupMessage(null);
    if (Platform.OS === "web") {
      void pickTextFileOnWeb().then((text) => {
        if (text == null) return;
        if (!text.trim()) {
          setBackupMessage("That file was empty.");
          return;
        }
        void applyBackup(text);
      });
      return;
    }
    void pickNativeBackup().then((text) => {
      if (text != null) void applyBackup(text);
    }).catch(() => setBackupMessage("Could not read the backup. Select a JSON file or paste the backup text."));

  };

  const move = async (index: number, direction: -1 | 1) => {
    const next = [...roles];
    const target = index + direction;
    if (target < 0 || target >= next.length) return;
    const item = next[index];
    if (!item) return;
    next.splice(index, 1);
    next.splice(target, 0, item);
    setRoles(next);
    await reorderRoles(database, next.map((role) => role.id));
  };

  return (
    <>
      <Title>Settings</Title>
      <Card>
        <Text style={{ color: palette.text, fontSize: 18, fontWeight: "700" }}>Support</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Send feedback" onPress={() => router.push("/feedback")} style={{ minHeight: 44, justifyContent: "center" }}>
          <Text style={{ color: palette.text, fontWeight: "700", fontSize: 17 }}>Send feedback</Text>
          <Text style={{ color: palette.muted, fontSize: 13 }}>A rating and a note. Your shifts stay on this device.</Text>
        </Pressable>
        <Button label={REPLAY_TOUR_LABEL} kind="secondary" onPress={() => router.push("/tour?replay=1")} />
        <Button label="See Pro" kind="secondary" onPress={() => router.push("/pro")} />
      </Card>
      <Card>
        <Text style={{ color: palette.text, fontSize: 18, fontWeight: "700" }}>This profile</Text>
        <Field label="Name" value={name} keyboard="default" onChangeText={setName} />
        <Field label="Default hourly wage" value={wage} onChangeText={setWage} hint="New roles inherit this. Saved shifts keep their own wage." />
        <GoalStylePicker
          value={resolveGoalStyle(profile.goalIndicator, profile.showTipJar)}
          onChange={(goalIndicator) => void saveTipJar({ goalIndicator, showTipJar: goalIndicator !== "off" })}
        />
        <Text style={{ color: palette.muted, fontWeight: "600" }}>Week starts on</Text>
        <WeekStartPicker value={weekStartsOn} onChange={setWeekStartsOn} />
        <Text style={{ color: palette.muted, fontWeight: "600" }}>Pay period starts on</Text>
        <Text style={{ color: palette.faint, fontSize: 13 }}>Separate from the week above. A weekly Friday payday often starts on Friday.</Text>
        <WeekStartPicker value={payStartsOn} onChange={setPayStartsOn} />
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Pay every week" onPress={() => setPayWeeks(1)} style={{ flex: 1, minHeight: 44, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: payWeeks === 1 ? palette.primary : palette.card, borderWidth: 1, borderColor: palette.line }}>
            <Text style={{ color: payWeeks === 1 ? palette.onPrimary : palette.text, fontWeight: "700" }}>Every week</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Pay every two weeks" onPress={() => setPayWeeks(2)} style={{ flex: 1, minHeight: 44, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: payWeeks === 2 ? palette.primary : palette.card, borderWidth: 1, borderColor: palette.line }}>
            <Text style={{ color: payWeeks === 2 ? palette.onPrimary : palette.text, fontWeight: "700" }}>Every two weeks</Text>
          </Pressable>
        </View>
        <Stepper
          label="Lunch cutoff"
          value={formatClock(cutoff)}
          hint="Shifts starting before this count as lunch. This does not change your totals."
          onMinus={() => setCutoff((current) => Math.max(0, current - 15))}
          onPlus={() => setCutoff((current) => Math.min(1439, current + 15))}
        />
        <Stepper
          label="Double / all-day threshold"
          value={formatHoursPhrase(threshold)}
          hint="Shifts longer than this count as a double / all-day unless you mark one otherwise."
          onMinus={() => setThreshold((current) => Math.max(360, current - 30))}
          onPlus={() => setThreshold((current) => Math.min(720, current + 30))}
        />
        <ErrorList errors={errors} />
        <Button label="Save profile" onPress={() => void saveProfile()} />
      </Card>

      <Card>
        <Text style={{ color: palette.text, fontSize: 18, fontWeight: "700" }}>Roles</Text>
        {roles.map((role, index) => (
          <View key={role.id} style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 48 }}>
            <Pressable accessibilityRole="button" accessibilityLabel={role.name} onPress={() => router.push(`/role/${role.id}`)} style={{ flex: 1, minHeight: 44, justifyContent: "center" }}>
              <Text style={{ color: palette.text, fontSize: 17, fontWeight: "700" }}>{role.name}</Text>
              <Text style={{ color: palette.faint, fontSize: 13 }}>{postureLabel(role.posture)} · {role.tipOutSettlement === "cash" ? "Tip-out paid in cash" : "Taken from paycheck"}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={`Move ${role.name} up`} onPress={() => void move(index, -1)} style={stepStyle(palette.line)}>
              <Text style={{ color: palette.text, fontSize: 18 }}>↑</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={`Move ${role.name} down`} onPress={() => void move(index, 1)} style={stepStyle(palette.line)}>
              <Text style={{ color: palette.text, fontSize: 18 }}>↓</Text>
            </Pressable>
          </View>
        ))}
        <Button label="Add a role" kind="secondary" onPress={() => router.push("/role/new")} />
      </Card>

      <Card>
        <Text style={{ color: palette.text, fontSize: 18, fontWeight: "700" }}>Back up your shifts</Text>
        <Muted>
          {Platform.OS === "web"
            ? "A CSV is this profile’s shifts. A backup is everything: profiles, roles, shifts, bills, envelopes, goals, pay stubs, and settings. Shifts live only in this browser, so a copy elsewhere is the only backup."
            : "A CSV is this profile’s shifts, as text you can copy. A backup is everything: profiles, roles, shifts, bills, envelopes, goals, pay stubs, and settings. Shifts live only on this phone, so a copy elsewhere is the only backup."}
        </Muted>
        <Muted>Backups are unencrypted and can include pay-stub photos from every profile. Keep files and copied text private. CSV files cannot restore your ledger.</Muted>
        <Muted>{lastBackupLabel(lastBackup)}</Muted>
        <Button label="Make a CSV of my shifts" kind="secondary" onPress={() => void makeCsv()} />
        {exportText ? (
          <Text selectable style={{ color: palette.text, fontSize: 12 }}>
            {exportText}
          </Text>
        ) : null}
        <Button label="Year-end tip report" kind="secondary" onPress={() => router.push("/report/year")} />
        <Button label="Save a backup" kind="secondary" onPress={() => void saveBackup().catch(() => setBackupMessage("Could not finish the backup. Check for the file and try again."))} />
        {backupText ? (
          <Text selectable style={{ color: palette.text, fontSize: 12 }}>
            {backupText}
          </Text>
        ) : null}
        <Button label="Restore from backup" kind="secondary" onPress={startRestore} />
        {Platform.OS !== "web" ? (
          <Button label={showPaste ? "Hide backup text" : "Paste backup text"} kind="secondary" onPress={() => setShowPaste(!showPaste)} />
        ) : null}
        {showPaste ? (
          <>
            <Field
              label="Paste a backup"
              value={pasteText}
              onChangeText={setPasteText}
              placeholder=""
              keyboard="default"
              multiline
            />
            <Button label="Use this backup" kind="secondary" onPress={() => void applyBackup(pasteText)} />
          </>
        ) : null}
        {backupMessage ? <Muted>{backupMessage}</Muted> : null}
      </Card>

      <Button label="Delete all shifts on this profile" kind="danger" onPress={() => void confirmDeleteShifts()} />
      <Button label="Delete this profile" kind="danger" onPress={() => void confirmDeleteProfile()} />

      <Card>
        <Text style={{ color: palette.text, fontSize: 18, fontWeight: "700" }}>All profiles</Text>
        {profiles.map((profile) => (
          <Pressable
            key={profile.id}
            accessibilityRole="button"
            accessibilityLabel={profile.name}
            onPress={() => void setActive(profile.id)}
            style={{ minHeight: 44, justifyContent: "center" }}
          >
            <Text style={{ color: profile.id === activeProfile.id ? palette.accent : palette.text, fontSize: 17, fontWeight: "700" }}>
              {profile.name}
              {profile.id === activeProfile.id ? " · active" : ""}
            </Text>
          </Pressable>
        ))}
        <Button label="Add another profile" kind="secondary" onPress={() => router.push("/profile/new")} />
      </Card>

      <Card>
        <Text style={{ color: palette.text, fontSize: 18, fontWeight: "700" }}>Appearance</Text>
        <Muted>Saved on this profile. Every pattern is on this screen. Pick one, then change its colors.</Muted>
        <AppearancePicker
          value={appearance}
          onChange={(next) => {
            if (tourTarget === "appearance") return;
            void saveProfileAppearance(next);
          }}
        />
        <TourAnchor id="appearance">
          <View ref={fontsColorsRef as never} collapsable={false} onLayout={() => placeFocus.current()}>
            <AppearanceType
              value={appearance}
              onChange={(next) => {
                if (tourTarget === "appearance") return;
                void saveProfileAppearance(next);
              }}
            />
          </View>
        </TourAnchor>
      </Card>

      <Card>
        <Text style={{ color: palette.text, fontSize: 18, fontWeight: "700" }}>About</Text>
        <Muted>Apron Pocket {version}</Muted>
        <Muted>Apron Pocket is a personal record of what you enter. It is not tax, payroll, or legal advice.</Muted>
        <Muted>
          {Platform.OS === "web"
            ? "This web copy keeps your shifts in this browser. It does not upload them, and it does not share them with a copy you install from the App Store."
            : "Your shifts stay on this phone. If you back up your phone, your shifts may be in that backup. Apron Pocket does not upload them."}
        </Muted>
      </Card>

      <Button label="Delete all data" kind="danger" onPress={() => router.push("/data/delete")} />
    </>
  );
}

function csvFilename(profileName: string): string {
  const safe = profileName.replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "") || "shifts";
  const now = new Date();
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  return `apron-pocket-${safe}-${day}.csv`;
}

async function pickNativeBackup(): Promise<string | null> {
  const picker = await import("expo-document-picker");
  const { File, Paths } = await import("expo-file-system");
  const result = await picker.getDocumentAsync({ type: ["application/json", "text/plain"], copyToCacheDirectory: true });
  if (result.canceled || !result.assets[0]) return null;
  const file = new File(result.assets[0].uri);
  try {
    return await file.text();
  } finally {
    // Never delete the selected original. Only remove the picker’s cache copy.
    const cache = Paths.cache.uri.replace(/\/$/, "") + "/";
    if (file.uri.startsWith(cache) && file.exists) file.delete();
  }
}

function pickTextFileOnWeb(): Promise<string | null> {
  if (Platform.OS !== "web") return Promise.resolve(null);
  const web = globalThis as unknown as {
    document?: {
      createElement: (tag: string) => {
        type: string;
        accept: string;
        onchange: ((event: { target?: { files?: ArrayLike<unknown> | null } }) => void) | null;
        click: () => void;
      };
    };
    FileReader?: new () => {
      result: string | ArrayBuffer | null;
      onload: (() => void) | null;
      onerror: (() => void) | null;
      readAsText: (file: unknown) => void;
    };
  };
  if (!web.document || !web.FileReader) return Promise.resolve(null);
  return new Promise((resolve) => {
    const input = web.document!.createElement("input");
    input.type = "file";
    input.accept = "application/json,.json,text/plain";
    input.onchange = (event) => {
      const files = event.target?.files;
      const file = files && files.length > 0 ? files[0] : null;
      if (!file) {
        resolve(null);
        return;
      }
      const reader = new web.FileReader!();
      reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsText(file);
    };
    input.click();
  });
}

function confirmReplaceWithBackup(backup: { profiles: unknown[]; shifts: unknown[]; payStubs: unknown[] }, onYes: () => void): void {
  void ask({
    title: "Replace everything with this backup?",
    message:
      `This backup contains ${backup.profiles.length} profile(s), ${backup.shifts.length} shift(s) and ${backup.payStubs.length} pay stub(s). Restoring replaces all current records. Save a separate backup first to keep them.`,
    cancel: "Cancel",
    confirm: "Replace everything",
    destructive: true,
  }).then((yes) => {
    if (yes) onYes();
  });
}

function postureLabel(posture: Role["posture"]): string {
  if (posture === "tips_out") return "I tip out";
  if (posture === "receives_share") return "I receive tip share";
  return "Both";
}

function stepStyle(border: string) {
  return { width: 44, height: 44, borderRadius: 12, borderWidth: 1, borderColor: border, alignItems: "center" as const, justifyContent: "center" as const };
}

function Stepper({
  label,
  value,
  hint,
  onMinus,
  onPlus,
}: {
  label: string;
  value: string;
  hint: string;
  onMinus: () => void;
  onPlus: () => void;
}) {
  const { palette } = useTheme();
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ color: palette.muted, fontWeight: "600" }}>{label}</Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={`Decrease ${label}`} onPress={onMinus} style={stepStyle(palette.line)}>
          <Text style={{ color: palette.text, fontSize: 22 }}>−</Text>
        </Pressable>
        <Text style={{ color: palette.text, fontSize: 18, fontWeight: "700", flex: 1, textAlign: "center" }}>{value}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={`Increase ${label}`} onPress={onPlus} style={stepStyle(palette.line)}>
          <Text style={{ color: palette.text, fontSize: 22 }}>+</Text>
        </Pressable>
      </View>
      <Muted>{hint}</Muted>
    </View>
  );
}
