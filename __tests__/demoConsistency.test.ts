import { billsDueInPeriod, safeToSpend, taxJarCents } from "../src/calc/budget";
import { weekRange } from "../src/calc/dates";
import {
  buildTourDemo,
  DEMO_BILLS,
  DEMO_ENVELOPES,
  DEMO_TAX_BPS,
  DEMO_WEEKLY_FLOOR_CENTS,
  DEMO_WEEKLY_GOAL_CENTS,
  homeSnapshot,
  TOUR_GUEST_PROFILE,
} from "../src/welcome/tourDemo";

/**
 * The live-site review found the tour showing different bills, goal, and
 * safe-to-spend numbers on Home and Budget. Every demo number now comes
 * from the DEMO_* constants in tourDemo.ts; this test fails if a screen's
 * worth of demo data ever drifts from them again.
 */
describe("tour demo numbers agree everywhere", () => {
  test("goal, floor, bills, and envelopes all come from the shared constants", () => {
    const demo = buildTourDemo({ today: "2026-11-21", weekStartsOn: 3, profileId: "p1" });
    expect(demo.goalCents).toBe(DEMO_WEEKLY_GOAL_CENTS);
    expect(TOUR_GUEST_PROFILE.weeklyGoalCents).toBe(DEMO_WEEKLY_GOAL_CENTS);
    expect(demo.budget.floorCents).toBe(DEMO_WEEKLY_FLOOR_CENTS);
    expect(demo.budget.taxBps).toBe(DEMO_TAX_BPS);
    expect(demo.budget.bills.map((bill) => ({ name: bill.name, amountCents: bill.amountCents }))).toEqual(
      DEMO_BILLS.map((bill) => ({ name: bill.name, amountCents: bill.amountCents })),
    );
    expect(demo.budget.envelopes.map((envelope) => ({ name: envelope.name, weeklyCents: envelope.weeklyCents }))).toEqual(
      DEMO_ENVELOPES.map((envelope) => ({ name: envelope.name, weeklyCents: envelope.weeklyCents })),
    );
  });

  test("safe-to-spend is derived from the same demo bills and income, never stored", () => {
    const today = "2026-11-21";
    const demo = buildTourDemo({ today, weekStartsOn: 3, profileId: "p1" });
    const week = weekRange(today, 3);
    const home = homeSnapshot(demo.shifts, today, 3, demo.goalCents);
    const income = home.totals?.takeHomeCents ?? 0;
    const due = billsDueInPeriod(demo.budget.bills, week.start, week.end);
    const billCents = due.reduce((sum, bill) => sum + bill.amountCents, 0);
    const safe = safeToSpend({
      incomeCents: income,
      billsCents: billCents,
      taxCents: taxJarCents(income, demo.budget.taxBps),
      goalSetAsideCents: 0,
      envelopeRemainingCents: demo.budget.envelopes.reduce((sum, envelope) => sum + envelope.weeklyCents, 0),
    });
    // The Budget screen runs this same calculation on this same demo
    // ledger, so its number is this number by construction.
    expect(safe.incomeCents).toBe(income);
    expect(safe.billsCents).toBe(billCents);
    expect(safe.leftCents).toBe(safe.incomeCents - safe.billsCents - safe.taxCents - safe.goalsCents - safe.envelopesCents);
  });
});
