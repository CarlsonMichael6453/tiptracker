import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, View } from "react-native";
import { formatHoursPhrase, formatMoney, formatRate } from "../../src/calc/format";
import { formatWeekdayDate, todayCivil, weekRange } from "../../src/calc/dates";
import { periodTotals } from "../../src/calc/period";
import { paceReport } from "../../src/calc/tipJar";
import type { ShiftRecord } from "../../src/domain/types";
import { listShiftsInRange } from "../../src/repo/repository";
import { useApp } from "../../src/state/AppState";
import { Button, Card, Muted, Screen, Title } from "../../src/ui/components";
import { BackupNudge, HomeScreenHint, MovedNotice } from "../../src/ui/DataSafety";
import { useTourDemo, useWorkingProfile } from "../../src/ui/TourDemo";
import { TourAnchor } from "../../src/ui/TourLayer";
import { homeSnapshot } from "../../src/welcome/tourDemo";
import { useTheme } from "../../src/ui/theme";
import { Text } from "../../src/ui/text";

export default function Home() {
  const { db, profiles, setActive } = useApp();
  const activeProfile = useWorkingProfile();
  const demo = useTourDemo();
  const { palette } = useTheme();
  const [latest, setLatest] = useState<ShiftRecord | null>(null);
  const [weekLabel, setWeekLabel] = useState("No shifts this week.");
  const [takeHome, setTakeHome] = useState<string | null>(null);
  const [detail, setDetail] = useState("");
  const [openSwitcher, setOpenSwitcher] = useState(false);
  const [pace, setPace] = useState("");
  const [visits, setVisits] = useState(0);

  const load = useCallback(async () => {
    if (!db || !activeProfile) return;
    setVisits((count) => count + 1);
    const today = todayCivil();
    const week = weekRange(today, activeProfile.weekStartsOn);
    const shifts = await listShiftsInRange(db, activeProfile.id, week.start, week.end);
    if (shifts.length === 0) {
      setTakeHome(null);
      setWeekLabel("No shifts this week.");
      setDetail("");
    } else {
      const totals = periodTotals(shifts);
      setTakeHome(formatMoney(totals.takeHomeCents));
      setWeekLabel("");
      setDetail(
        `${formatRate(totals.realHourlyCents)} · ${formatHoursPhrase(totals.minutes)} · ${totals.shifts} ${totals.shifts === 1 ? "shift" : "shifts"}`,
      );
    }
    const recent = await listShiftsInRange(db, activeProfile.id, "0001-01-01", "9999-12-31");
    setLatest(recent[0] ?? null);
    setPace(
      paceReport({
        today,
        weekStartsOn: activeProfile.weekStartsOn,
        goalCents: activeProfile.weeklyGoalCents,
        shifts: recent.map((shift) => ({ shiftDate: shift.shiftDate, takeHomeCents: shift.takeHomeCents })),
      }).paceLine,
    );
  }, [db, activeProfile]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  if (!activeProfile)
    return (
      <Screen tipJar>
        <Title>Home</Title>
        <Card>
          <Muted>No profile yet. Finish the quick intro and tonight's shift can be logged here.</Muted>
          <Button label="Set up my profile" onPress={() => router.push("/onboarding")} />
        </Card>
      </Screen>
    );
  const snap = demo.active ? homeSnapshot(demo.shifts, todayCivil(), activeProfile.weekStartsOn, demo.goalCents) : null;
  const shownTakeHome = snap ? (snap.totals ? formatMoney(snap.totals.takeHomeCents) : null) : takeHome;
  const shownDetail = snap
    ? snap.totals
      ? `${formatRate(snap.totals.realHourlyCents)} · ${formatHoursPhrase(snap.totals.minutes)} · ${snap.totals.shifts} ${snap.totals.shifts === 1 ? "shift" : "shifts"}`
      : ""
    : detail;
  const shownWeekLabel = snap ? (snap.totals ? "" : "No shifts this week.") : weekLabel;
  const shownPace = snap ? snap.paceLine : pace;
  const shownLatest = snap ? snap.latest : latest;

  return (
    <Screen tipJar>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
        <Title>{activeProfile.name}</Title>
        {profiles.length > 1 ? (
          <Button label="Switch" kind="secondary" onPress={() => setOpenSwitcher((open) => !open)} />
        ) : null}
      </View>
      {openSwitcher ? (
        <Card>
          {profiles.map((profile) => (
            <Pressable
              key={profile.id}
              accessibilityRole="button"
              accessibilityLabel={`Switch to ${profile.name}`}
              onPress={() => {
                void setActive(profile.id);
                setOpenSwitcher(false);
              }}
              style={{ minHeight: 44, justifyContent: "center" }}
            >
              <Text style={{ color: profile.id === activeProfile.id ? palette.accent : palette.text, fontSize: 17, fontWeight: "700" }}>
                {profile.name}
              </Text>
            </Pressable>
          ))}
        </Card>
      ) : null}
      {db && !demo.active ? <MovedNotice db={db} /> : null}
      {demo.active ? null : <HomeScreenHint />}
      <TourAnchor id="log-shift">
        <Button label="Log shift" onPress={() => router.push("/shift/new")} />
      </TourAnchor>
      <Card>
        <Muted>This week · before tax</Muted>
        {shownTakeHome == null ? (
          <Text style={{ color: palette.text, fontSize: 22, fontWeight: "700" }}>{shownWeekLabel}</Text>
        ) : (
          <>
            <Text style={{ color: palette.accent, fontSize: 40, fontWeight: "800" }}>{shownTakeHome}</Text>
            <Text style={{ color: palette.text, fontSize: 16 }}>{shownDetail}</Text>
          </>
        )}
        <Text style={{ color: palette.faint, fontSize: 13 }}>Real hourly = (wages + tips − tip-outs) ÷ hours.</Text>
        <TourAnchor id="pace-line">
          <Text style={{ color: palette.text, fontSize: 15 }}>{shownPace || "Log a couple of weeks to see your pace."}</Text>
        </TourAnchor>
      </Card>
      {shownLatest ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            if (demo.active) return;
            router.push(`/shift/${shownLatest.id}`);
          }}
        >
          <Card>
            <Muted>Latest shift</Muted>
            <Text style={{ color: palette.text, fontSize: 18, fontWeight: "700" }}>
              {formatWeekdayDate(shownLatest.shiftDate)} · {shownLatest.roleName}
            </Text>
            <Text style={{ color: palette.muted, fontSize: 16 }}>
              {formatHoursPhrase(shownLatest.durationMinutes)} · {formatMoney(shownLatest.takeHomeCents)}
            </Text>
          </Card>
        </Pressable>
      ) : (
        <Muted>No shifts yet. Log tonight when you clock out.</Muted>
      )}
      {!demo.active && latest?.roleId && latest.profileId === activeProfile.id ? (
        <Button label="Repeat last shift setup" kind="secondary" onPress={() => router.push({ pathname: "/shift/new", params: { repeat: latest.id } })} />
      ) : null}
      {db && !demo.active ? <BackupNudge db={db} hasShifts={latest != null} refreshKey={visits} /> : null}
    </Screen>
  );
}
