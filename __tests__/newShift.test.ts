import type { Profile, Role } from "../src/domain/types";
import { newShiftDraft } from "../src/features/shift/model";
import { defaultAppearance } from "../src/ui/appearance";

const profile: Profile = {
  id: "p",
  name: "Night",
  defaultWageCents: 1650,
  weekStartsOn: 3,
  lunchCutoffMinutes: 16 * 60,
  doubleThresholdMinutes: 8 * 60,
  lastRoleId: "server",
  appearance: defaultAppearance(),
  weeklyGoalCents: null,
  showTipJar: true,
  goalIndicator: "jar",
  tipJarCelebratedWeek: null,
  payPeriodStartsOn: 5,
  payPeriodWeeks: 1,
  createdAt: "",
  updatedAt: "",
};

const server: Role = {
  id: "server",
  profileId: "p",
  name: "Server",
  posture: "tips_out",
  defaultWageCents: null,
  tipOutSettlement: "cash",
  sortOrder: 0,
  tipOutDefaults: [],
};

describe("Log shift opens on the right night", () => {
  test("a Tuesday close logged at 12:40am Wednesday starts on Tuesday", () => {
    const draft = newShiftDraft(profile, [server], { now: new Date(2026, 11, 9, 0, 40) });
    expect(draft.date).toBe("2026-12-08");
  });

  test("at 3:59am it is still the night before, at 4:00am it is today", () => {
    expect(newShiftDraft(profile, [server], { now: new Date(2026, 11, 9, 3, 59) }).date).toBe("2026-12-08");
    expect(newShiftDraft(profile, [server], { now: new Date(2026, 11, 9, 4, 0) }).date).toBe("2026-12-09");
  });

  test("the role and wage are still prefilled", () => {
    const draft = newShiftDraft(profile, [server], { now: new Date(2026, 11, 9, 23, 15) });
    expect(draft.roleId).toBe("server");
    expect(draft.wageText).toBe("16.50");
  });
});

describe("Log shift opens on the last hours entry", () => {
  test("total hours by default", () => {
    expect(newShiftDraft(profile, [server], { now: new Date(2026, 11, 9, 22, 0) }).hoursMode).toBe("duration");
  });

  test("start & end when the last shift used clock times", () => {
    expect(newShiftDraft(profile, [server], { now: new Date(2026, 11, 9, 22, 0), hoursMode: "clock" }).hoursMode).toBe("clock");
  });
});
