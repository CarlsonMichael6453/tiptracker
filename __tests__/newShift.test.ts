import { parseMoney, parsePercent } from "../src/calc/money";
import type { Profile, Role, ShiftRecord } from "../src/domain/types";
import { newShiftDraft, prepareShift, repeatShiftDraft } from "../src/features/shift/model";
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

test("five hours at $16.50 and a decimal-comma tip pays $95 before withholding", () => {
  const draft = { ...newShiftDraft(profile, [server], { now: new Date(2026, 11, 9, 12) }),
    hoursText: "5", tipsTotalText: "12,50", wageText: "16,50" };
  const result = prepareShift(draft, profile, [server], "2026-12-09");
  expect(result.errors).toEqual([]);
  expect(result.write?.snapshot).toMatchObject({ takeHomeCents: 9500, realHourlyCents: 1900 });
  for (const text of ["1,2,3", "1$2", "$", "12,34.56", "1,000,2", "2.1.5", "1e2", "9007199254740992"]) {
    expect(parseMoney(text).status).toBe("invalid");
    expect(prepareShift({ ...draft, tipsTotalText: text }, profile, [server], draft.date).write).toBeNull();
  }
  for (const text of ["1,234.56", "1.234,56", " $ 1234,56 ", "$1,234.56"]) {
    expect(parseMoney(text)).toEqual({ status: "ok", cents: 123456 });
  }
  expect(parsePercent("2,75%")).toEqual({ status: "ok", basisPoints: 275 });
  expect(parsePercent("2,75,0").status).toBe("invalid");
});

test("repeat uses current role terms and a fresh service day without copying a prior shift’s money", () => {
  const role: Role = { ...server, defaultWageCents: 1800, tipOutSettlement: "paycheck",
    tipOutDefaults: [{ id: "rule", label: "Busser", kind: "percent_of_sales", basisPoints: 350, amountCents: null, sortOrder: 0 }] };
  const previous = { profileId: "p", roleId: "server", shiftDate: "2025-12-01", hoursMode: "clock", tipsMode: "split",
    startMinutes: 300, endMinutes: 850, wageCents: 1250, cashTipsCents: 100, cardTipsCents: 2300,
    salesCents: 35000, notes: "Do not copy", tipShareCents: 3300 } as ShiftRecord;
  const fresh = repeatShiftDraft(profile, [role], previous, new Date(2026, 11, 9, 1));
  expect(fresh).toMatchObject({ date: "2026-12-08", roleId: "server", wageText: "18",
    settlement: "paycheck", hoursMode: "clock", tipsMode: "split",
    startHour: "", endHour: "", hoursText: "", tipsTotalText: "", cashText: "", cardText: "",
    salesText: "", notes: "", tipShareTotalText: "", tipOutLines: [{ label: "Busser", percentText: "3.5" }] });
  expect(repeatShiftDraft(profile, [], previous)).toBeNull();
  expect(repeatShiftDraft(profile, [role], { ...previous, profileId: "another" })).toBeNull();
});
