import {
  buildYearEndReport,
  defaultReportYear,
  escapeHtml,
  monthBarHeights,
  reportYears,
  shiftsInYear,
  stubTipsInYear,
  TAX_NOTE,
  YEAR_CSV_HEADER,
  yearCsvFilename,
  yearEndPrintHtml,
  yearEndSummaryText,
  yearShiftsToCsv,
  yearTotals,
} from "../src/calc/yearEnd";
import type { ShiftRecord } from "../src/domain/types";

function shift(over: Partial<ShiftRecord>): ShiftRecord {
  return {
    id: "s1",
    profileId: "p1",
    roleId: null,
    roleName: "Server",
    shiftDate: "2026-11-20",
    hoursMode: "clock",
    startMinutes: 17 * 60,
    endMinutes: 23 * 60 + 30,
    durationMinutes: 390,
    wageCents: 500,
    tipsMode: "total",
    tipsTotalCents: 20000,
    cashTipsCents: null,
    cardTipsCents: null,
    salesCents: 90000,
    tipShareMode: "none",
    mealOverride: null,
    doubleOverride: null,
    tipOutSettlement: "cash",
    notes: null,
    guestTipsCents: 20000,
    tipShareCents: 0,
    grossTipsCents: 20000,
    tipOutTotalCents: 4500,
    wageEarningsCents: 3250,
    netTipsCents: 15500,
    takeHomeCents: 18750,
    createdAt: "2026-11-20T23:40:00.000Z",
    updatedAt: "2026-11-20T23:40:00.000Z",
    tipOutLines: [],
    tipShareLines: [],
    ...over,
  };
}

describe("year picker", () => {
  test("defaults to this year, and to last year in January", () => {
    expect(defaultReportYear("2026-12-05")).toBe(2026);
    expect(defaultReportYear("2026-02-01")).toBe(2026);
    expect(defaultReportYear("2027-01-01")).toBe(2026);
    expect(defaultReportYear("2027-01-31")).toBe(2026);
  });

  test("lists years with shifts, newest first, and always the default year", () => {
    const shifts = [shift({ shiftDate: "2024-06-01" }), shift({ shiftDate: "2025-06-01" }), shift({ shiftDate: "2025-07-01" })];
    expect(reportYears(shifts, "2026-12-05")).toEqual([2026, 2025, 2024]);
    expect(reportYears([], "2027-01-10")).toEqual([2026]);
    expect(reportYears(shifts, "2027-01-10")).toEqual([2026, 2025, 2024]);
  });
});

describe("year totals", () => {
  test("an empty year is all zeros with blank averages", () => {
    const report = buildYearEndReport([shift({ shiftDate: "2025-03-01" })], 2026);
    expect(report.isEmpty).toBe(true);
    expect(report.totals.shifts).toBe(0);
    expect(report.totals.takeHomeCents).toBe(0);
    expect(report.totals.tipsPerHourCents).toBeNull();
    expect(report.totals.tipsPerShiftCents).toBeNull();
    expect(report.bestMonth).toBeNull();
    expect(report.bestWeekday).toBeNull();
    expect(report.roles).toEqual([]);
    expect(report.months).toHaveLength(12);
    expect(report.months.every((m) => m.shifts === 0)).toBe(true);
    expect(monthBarHeights(report.months)).toEqual(Array(12).fill(0));
  });

  test("adds tips, tip-outs paid and received, net tips and take-home", () => {
    const shifts = [
      // Tip-out paid: 20000 guest tips, 4500 out.
      shift({ id: "a" }),
      // Tip share received: 10000 guest + 2500 share, 1000 out. Wages 2000.
      shift({
        id: "b",
        shiftDate: "2026-12-02",
        durationMinutes: 240,
        guestTipsCents: 10000,
        tipShareCents: 2500,
        grossTipsCents: 12500,
        tipOutTotalCents: 1000,
        wageEarningsCents: 2000,
        netTipsCents: 11500,
        takeHomeCents: 13500,
      }),
    ];
    const t = yearTotals(shifts);
    expect(t.shifts).toBe(2);
    expect(t.minutes).toBe(630);
    expect(t.wageEarningsCents).toBe(5250);
    expect(t.guestTipsCents).toBe(30000);
    expect(t.tipShareCents).toBe(2500);
    expect(t.tipsBeforeTipOutCents).toBe(32500);
    expect(t.tipOutPaidCents).toBe(5500);
    expect(t.netTipsCents).toBe(27000);
    expect(t.netTipsCents).toBe(t.tipsBeforeTipOutCents - t.tipOutPaidCents);
    expect(t.takeHomeCents).toBe(32250);
    expect(t.takeHomeCents).toBe(t.wageEarningsCents + t.netTipsCents);
    expect(t.tipsPerShiftCents).toBe(13500);
    // 27000 cents over 10.5 hours.
    expect(t.tipsPerHourCents).toBe(2571);
    expect(t.realHourlyCents).toBe(3071);
  });

  test("keeps cash and card only from shifts entered split, and the rest as one total", () => {
    const shifts = [
      shift({ id: "a", tipsMode: "split", cashTipsCents: 6000, cardTipsCents: 14000, tipsTotalCents: null, guestTipsCents: 20000 }),
      shift({ id: "b", tipsMode: "total", guestTipsCents: 5000, grossTipsCents: 5000, netTipsCents: 500, tipOutTotalCents: 4500 }),
    ];
    const t = yearTotals(shifts);
    expect(t.cashTipsCents).toBe(6000);
    expect(t.cardTipsCents).toBe(14000);
    expect(t.unsplitTipsCents).toBe(5000);
    expect(t.guestTipsCents).toBe(25000);
    expect(t.cashTipsCents + t.cardTipsCents + t.unsplitTipsCents).toBe(t.guestTipsCents);
  });

  test("a negative net after a big tip-out stays negative in the totals", () => {
    const t = yearTotals([shift({ guestTipsCents: 1000, grossTipsCents: 1000, tipOutTotalCents: 3000, netTipsCents: -2000, takeHomeCents: 1250 })]);
    expect(t.netTipsCents).toBe(-2000);
    expect(t.tipsPerShiftCents).toBe(-2000);
  });
});

describe("year boundaries", () => {
  test("counts a close-out shift by the day it started", () => {
    const newYearsEve = shift({ id: "nye", shiftDate: "2026-12-31", startMinutes: 18 * 60, endMinutes: 2 * 60, durationMinutes: 480 });
    const newYearsDay = shift({ id: "nyd", shiftDate: "2027-01-01" });
    expect(shiftsInYear([newYearsEve, newYearsDay], 2026).map((s) => s.id)).toEqual(["nye"]);
    expect(shiftsInYear([newYearsEve, newYearsDay], 2027).map((s) => s.id)).toEqual(["nyd"]);
    const report = buildYearEndReport([newYearsEve, newYearsDay], 2026);
    expect(report.months[11].shifts).toBe(1);
    expect(report.months[0].shifts).toBe(0);
    expect(report.totals.minutes).toBe(480);
  });
});

describe("best month and weekday", () => {
  test("picks the month with the most net tips, earlier month on a tie", () => {
    const shifts = [
      shift({ id: "a", shiftDate: "2026-03-05", netTipsCents: 10000 }),
      shift({ id: "b", shiftDate: "2026-07-04", netTipsCents: 30000 }),
      shift({ id: "c", shiftDate: "2026-09-04", netTipsCents: 30000 }),
    ];
    const report = buildYearEndReport(shifts, 2026);
    expect(report.bestMonth).toEqual({ month: 7, label: "July", netTipsCents: 30000 });
    expect(Math.max(...monthBarHeights(report.months))).toBe(1);
    expect(monthBarHeights(report.months)[2]).toBeCloseTo(1 / 3, 5);
    expect(monthBarHeights(report.months)[0]).toBe(0);
  });

  test("picks the weekday with the best average per shift, not the most shifts", () => {
    // 2026-11-06 is a Friday, 2026-11-07 a Saturday.
    const shifts = [
      shift({ id: "f1", shiftDate: "2026-11-06", netTipsCents: 20000 }),
      shift({ id: "f2", shiftDate: "2026-11-13", netTipsCents: 22000 }),
      shift({ id: "f3", shiftDate: "2026-11-20", netTipsCents: 18000 }),
      shift({ id: "s1", shiftDate: "2026-11-07", netTipsCents: 9000 }),
      shift({ id: "s2", shiftDate: "2026-11-14", netTipsCents: 9000 }),
      shift({ id: "s3", shiftDate: "2026-11-21", netTipsCents: 9000 }),
    ];
    expect(buildYearEndReport(shifts, 2026).bestWeekday).toEqual({ weekday: 5, name: "Friday", shifts: 3, avgNetTipsCents: 20000 });
  });

  test("one great shift does not beat a steady weekday", () => {
    const shifts = [
      shift({ id: "mon", shiftDate: "2026-11-02", netTipsCents: 90000 }),
      shift({ id: "f1", shiftDate: "2026-11-06", netTipsCents: 20000 }),
      shift({ id: "f2", shiftDate: "2026-11-13", netTipsCents: 20000 }),
      shift({ id: "f3", shiftDate: "2026-11-20", netTipsCents: 20000 }),
    ];
    expect(buildYearEndReport(shifts, 2026).bestWeekday?.name).toBe("Friday");
  });

  test("with only a few shifts, any weekday can win", () => {
    const shifts = [shift({ id: "mon", shiftDate: "2026-11-02", netTipsCents: 90000 }), shift({ id: "tue", shiftDate: "2026-11-03", netTipsCents: 100 })];
    expect(buildYearEndReport(shifts, 2026).bestWeekday?.name).toBe("Monday");
  });
});

describe("by job", () => {
  test("groups by job title ignoring case, most take-home first", () => {
    const shifts = [
      shift({ id: "a", roleName: "Server", takeHomeCents: 10000, netTipsCents: 8000 }),
      shift({ id: "b", roleName: " server ", takeHomeCents: 5000, netTipsCents: 4000 }),
      shift({ id: "c", roleName: "Bartender", takeHomeCents: 20000, netTipsCents: 15000 }),
      shift({ id: "d", roleName: "", takeHomeCents: 1000, netTipsCents: 500 }),
    ];
    const roles = buildYearEndReport(shifts, 2026).roles;
    expect(roles.map((r) => r.roleName)).toEqual(["Bartender", "Server", "No job title"]);
    expect(roles[1].shifts).toBe(2);
    expect(roles[1].takeHomeCents).toBe(15000);
  });
});

describe("pay stub tips", () => {
  test("adds the tips on stubs paid in the year", () => {
    const stubs = [
      { payDate: "2026-02-06", periodEnd: "2026-02-01", cashTipsCents: 1000, cardTipsCents: 5000 },
      { payDate: null, periodEnd: "2026-03-01", cashTipsCents: 200, cardTipsCents: 300 },
      { payDate: "2027-01-05", periodEnd: "2026-12-28", cashTipsCents: 9999, cardTipsCents: 9999 },
    ];
    expect(stubTipsInYear(stubs, 2026)).toEqual({ stubs: 2, cashTipsCents: 1200, cardTipsCents: 5300 });
    expect(stubTipsInYear(stubs, 2024)).toEqual({ stubs: 0, cashTipsCents: 0, cardTipsCents: 0 });
  });
});

describe("CSV of the year", () => {
  test("has the header, only that year's shifts, oldest first, and blank cash and card for one-total shifts", () => {
    const csv = yearShiftsToCsv(
      [
        shift({ id: "later", shiftDate: "2026-12-30", tipsMode: "split", cashTipsCents: 5000, cardTipsCents: 15000, notes: "Busy, loud" }),
        shift({ id: "early", shiftDate: "2026-01-02" }),
        shift({ id: "other", shiftDate: "2025-12-31" }),
      ],
      2026,
    );
    const lines = csv.split("\n");
    expect(lines[0]).toBe(YEAR_CSV_HEADER);
    expect(lines).toHaveLength(3);
    expect(lines[1]).toBe("2026-01-02,Server,5:00pm,11:30pm,390,5.00,,,200.00,0.00,45.00,155.00,32.50,187.50,");
    expect(lines[2]).toBe('2026-12-30,Server,5:00pm,11:30pm,390,5.00,50.00,150.00,200.00,0.00,45.00,155.00,32.50,187.50,"Busy, loud"');
  });

  test("an empty year is just the header, and the filename has the year", () => {
    expect(yearShiftsToCsv([], 2026)).toBe(YEAR_CSV_HEADER);
    expect(yearCsvFilename("Main job", 2026)).toBe("apron-pocket-Main-job-2026-tips.csv");
    expect(yearCsvFilename("", 2026)).toBe("apron-pocket-shifts-2026-tips.csv");
  });
});

describe("summary text and printable page", () => {
  const report = buildYearEndReport([shift({ id: "a" }), shift({ id: "b", roleName: "Bartender", shiftDate: "2026-12-01" })], 2026);

  test("text has the totals and the tax wording", () => {
    const text = yearEndSummaryText(report, "Main job");
    expect(text).toContain("year-end tip report, 2026");
    expect(text).toContain("Tip-outs paid: $90.00");
    expect(text).toContain("Net tips: $310.00");
    expect(text).toContain("Total before withholding: $375.00");
    expect(text).toContain("By job");
    expect(text).toContain("For reference, not tax advice");
    expect(TAX_NOTE).toMatch(/box 7/);
    expect(TAX_NOTE).toMatch(/box 8/);
    expect(TAX_NOTE).toMatch(/4137/);
  });

  test("an empty year says so in plain words", () => {
    expect(yearEndSummaryText(buildYearEndReport([], 2026), "")).toBe("Apron Pocket year-end tip report, 2026\n\nNo shifts in 2026.");
    expect(yearEndPrintHtml(buildYearEndReport([], 2026), "")).toContain("No shifts in 2026.");
  });

  test("the printable page escapes typed text", () => {
    expect(escapeHtml(`<b>"x" & 'y'</b>`)).toBe("&lt;b&gt;&quot;x&quot; &amp; &#39;y&#39;&lt;/b&gt;");
    const html = yearEndPrintHtml(report, "<script>alert(1)</script>");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
  });
});
