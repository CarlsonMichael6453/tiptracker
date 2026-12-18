import {
  baselineIncome,
  budgetCsv,
  cashOnHand,
  moveBuffer,
  billsDueInPeriod,
  drawFromBuffer,
  leftAfterBills,
  percentile25,
  safeToSpend,
  sweepToBuffer,
  taxJarCents,
  type BudgetBill,
} from "../src/calc/budget";
import { emptyBudget } from "../src/budget/types";
import type { ShiftRecord } from "../src/domain/types";
import { canAdd, isPro, limitFor } from "../src/config/pro";

const rent: BudgetBill = { id: "rent", name: "Rent", amountCents: 80000, frequency: "monthly", dueDay: 12, dueMonth: null, sinking: false };
const phone: BudgetBill = { id: "phone", name: "Phone", amountCents: 4000, frequency: "weekly", dueDay: 5, dueMonth: null, sinking: false };

describe("budget math", () => {
  test("the slow-week baseline is the 25th percentile, or the floor the user set", () => {
    expect(percentile25([40000, 80000, 60000, 20000])).toBe(20000);
    expect(baselineIncome("percentile", 30000, [40000, 80000, 60000, 20000])).toBe(20000);
    expect(baselineIncome("floor", 35000, [80000])).toBe(35000);
    expect(baselineIncome("percentile", 35000, [])).toBe(35000);
  });

  test("a bill is due when its day falls in the pay period", () => {
    const due = billsDueInPeriod([rent, phone], "2026-11-09", "2026-11-15");
    expect(due.map((bill) => bill.name).sort()).toEqual(["Phone", "Rent"]);
    expect(billsDueInPeriod([rent], "2026-11-16", "2026-11-22")).toEqual([]);
  });

  test("left after bills and the tax jar use this week's take-home", () => {
    expect(leftAfterBills(52000, 12000)).toBe(40000);
    expect(taxJarCents(52000, 1500)).toBe(7800);
    expect(taxJarCents(0, 1500)).toBe(0);
  });

  test("safe to spend subtracts bills, tax, goals, and envelopes", () => {
    const safe = safeToSpend({
      incomeCents: 80000,
      billsCents: 20000,
      taxCents: 8000,
      goalSetAsideCents: 4000,
      envelopeRemainingCents: 6000,
    });
    expect(safe.leftCents).toBe(42000);
  });

  test("surplus above baseline sweeps into the buffer and a slow week can draw it", () => {
    const swept = sweepToBuffer(80000, 50000, 10000);
    expect(swept).toEqual({ sweptCents: 30000, bufferCents: 40000 });
    const drawn = drawFromBuffer(20000, 50000, swept.bufferCents);
    expect(drawn).toEqual({ drawnCents: 30000, bufferCents: 10000 });
  });
});

describe("pro gating", () => {
  test("Pro is open until checkout exists, and the free caps are ready for when it does", () => {
    expect(isPro()).toBe(true);
    expect(limitFor("goals", true)).toBe(Number.POSITIVE_INFINITY);
    expect(limitFor("bills", false)).toBe(8);
    expect(limitFor("envelopes", false)).toBe(6);
    expect(limitFor("goals", false)).toBe(2);
    expect(canAdd("goals", 2, false)).toBe(false);
    expect(canAdd("goals", 2, true)).toBe(true);
  });
});

describe("money that has already moved", () => {
  test("a purchase within the envelope never increases safe-to-spend, and extra costs reduce it", () => {
    const left = (spent: number, other = 0, transfer = 0) => safeToSpend({
      incomeCents: 20000, billsCents: 0, taxCents: 2050, goalSetAsideCents: 0,
      envelopeRemainingCents: Math.max(0, 3000 - spent), spentCents: spent + other, bufferTransferCents: transfer,
    }).leftCents;
    expect(left(0)).toBe(14950);
    expect(left(1250)).toBe(left(0));
    expect(left(3200)).toBe(14750);
    expect(left(1250, 750)).toBe(14200);
    expect(left(1250, 750, 12000)).toBe(2200);
    expect(left(1250, 750, -2000)).toBe(16200);
  });

  test("a weekly sweep or draw only posts once, survives reload and reverses the original amount", () => {
    const ledger = emptyBudget("a");
    const start = "2026-11-16";
    const next = "2026-11-23";
    const swept = moveBuffer(ledger, start, 12000);
    expect(swept.bufferCents).toBe(12000);
    expect(moveBuffer(JSON.parse(JSON.stringify(swept)), start, 12000)).toEqual(swept);
    expect(moveBuffer(swept, start, 0)).toEqual(ledger);
    const drawn = moveBuffer(swept, next, -3000);
    expect(drawn.bufferCents).toBe(9000);
    expect(moveBuffer(drawn, next, -3000)).toEqual(drawn);
    expect(moveBuffer(drawn, next, 0).bufferCents).toBe(12000);
    expect(moveBuffer(swept, next, -13000)).toEqual(swept);
  });

  test("wallet reflects actual split-tender cash, including tip shares, shortfalls and deposits", () => {
    const ledger = emptyBudget("a");
    const shift = {
      id: "s", tipsMode: "split", cashTipsCents: 2000, cardTipsCents: 9000, tipShareCents: 1000,
      wageEarningsCents: 8200, tipOutSettlement: "cash", tipOutTotalCents: 3500, shiftDate: "2026-11-20",
    } as ShiftRecord;
    expect(cashOnHand(ledger, [shift])[0]?.cents).toBe(-500);
    expect(cashOnHand(ledger, [{ ...shift, tipOutSettlement: "paycheck" }])[0]?.cents).toBe(3000);
    expect(cashOnHand(ledger, [{ ...shift, tipsMode: "total" }])).toHaveLength(0);
    ledger.cash = cashOnHand(ledger, [shift]).map((chip) => ({ ...chip, deposited: true }));
    expect(cashOnHand(ledger, [shift])).toEqual(ledger.cash);
  });

  test("budget CSV protects formula-like and multiline names in the same way as shift CSV", () => {
    const csv = budgetCsv([{ type: "bill", date: "2026-11-20", name: "=1+1\rtest", cents: 1250 }]);
    expect(csv).toContain("\"'=1+1\rtest\",12.50");
  });
});
