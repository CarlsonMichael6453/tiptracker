import { MONTH_LONG, MONTH_SHORT, WEEKDAY_NAMES, weekdayIndex } from "./dates";
import { centsToPlain, csvCell } from "./shiftExport";
import { formatClock, formatHoursPhrase, formatMoney, formatRate } from "./format";
import { centsPerHour, roundDivSigned } from "./money";
import type { PayStub, ShiftRecord } from "../domain/types";

/** The fields of a saved shift that the year-end report reads. */
export type YearEndShift = Pick<
  ShiftRecord,
  | "shiftDate"
  | "roleName"
  | "durationMinutes"
  | "tipsMode"
  | "cashTipsCents"
  | "cardTipsCents"
  | "guestTipsCents"
  | "tipShareCents"
  | "tipOutTotalCents"
  | "wageEarningsCents"
  | "netTipsCents"
  | "takeHomeCents"
>;

export type YearTotals = {
  shifts: number;
  minutes: number;
  wageEarningsCents: number;
  /** Cash tips, from shifts where cash and card were entered separately. */
  cashTipsCents: number;
  /** Card tips, from shifts where cash and card were entered separately. */
  cardTipsCents: number;
  /** Tips from shifts where one total was entered, so cash and card are not known. */
  unsplitTipsCents: number;
  /** Tips from guests: cash + card + unsplit. */
  guestTipsCents: number;
  /** Tip-outs received (tip share from coworkers). */
  tipShareCents: number;
  /** Guest tips + tip share, before any tip-out. */
  tipsBeforeTipOutCents: number;
  tipOutPaidCents: number;
  /** Tips after tip-out. */
  netTipsCents: number;
  takeHomeCents: number;
  /** Net tips per hour worked. Null with no hours. */
  tipsPerHourCents: number | null;
  /** Net tips per shift. Null with no shifts. */
  tipsPerShiftCents: number | null;
  /** Wages + net tips per hour worked. Null with no hours. */
  realHourlyCents: number | null;
};

export type MonthRow = {
  /** 1 to 12. */
  month: number;
  label: string;
  shifts: number;
  minutes: number;
  tipsBeforeTipOutCents: number;
  tipOutPaidCents: number;
  netTipsCents: number;
  takeHomeCents: number;
};

export type RoleRow = YearTotals & { roleName: string };

export type YearEndReport = {
  year: number;
  isEmpty: boolean;
  totals: YearTotals;
  months: MonthRow[];
  /** Month with the most net tips. Null for an empty year. The earlier month wins a tie. */
  bestMonth: { month: number; label: string; netTipsCents: number } | null;
  /** Weekday with the highest average net tips per shift. Null for an empty year. */
  bestWeekday: { weekday: number; name: string; shifts: number; avgNetTipsCents: number } | null;
  /** One row per job title, most take-home first. */
  roles: RoleRow[];
};

/** A shift belongs to the year it started in: a close-out that runs past midnight on Dec 31 stays in that year. */
export function shiftYear(shiftDate: string): number {
  return Number(shiftDate.slice(0, 4));
}

/** This year, or last year during January, when the year just ended is the one people want. */
export function defaultReportYear(today: string): number {
  const year = shiftYear(today);
  return Number(today.slice(5, 7)) === 1 ? year - 1 : year;
}

/** Newest first. Always includes the default year, plus every year that has a shift. */
export function reportYears(shifts: Pick<YearEndShift, "shiftDate">[], today: string): number[] {
  const years = new Set<number>([defaultReportYear(today)]);
  for (const shift of shifts) years.add(shiftYear(shift.shiftDate));
  return [...years].sort((a, b) => b - a);
}

export function shiftsInYear<T extends Pick<YearEndShift, "shiftDate">>(shifts: T[], year: number): T[] {
  return shifts.filter((shift) => shiftYear(shift.shiftDate) === year);
}

export function yearTotals(shifts: YearEndShift[]): YearTotals {
  const sum = {
    minutes: 0,
    wageEarningsCents: 0,
    cashTipsCents: 0,
    cardTipsCents: 0,
    unsplitTipsCents: 0,
    tipShareCents: 0,
    tipOutPaidCents: 0,
    netTipsCents: 0,
    takeHomeCents: 0,
  };
  for (const shift of shifts) {
    sum.minutes += shift.durationMinutes;
    sum.wageEarningsCents += shift.wageEarningsCents;
    if (shift.tipsMode === "split") {
      sum.cashTipsCents += shift.cashTipsCents ?? 0;
      sum.cardTipsCents += shift.cardTipsCents ?? 0;
    } else {
      sum.unsplitTipsCents += shift.guestTipsCents;
    }
    sum.tipShareCents += shift.tipShareCents;
    sum.tipOutPaidCents += shift.tipOutTotalCents;
    sum.netTipsCents += shift.netTipsCents;
    sum.takeHomeCents += shift.takeHomeCents;
  }
  const guestTipsCents = sum.cashTipsCents + sum.cardTipsCents + sum.unsplitTipsCents;
  return {
    shifts: shifts.length,
    ...sum,
    guestTipsCents,
    tipsBeforeTipOutCents: guestTipsCents + sum.tipShareCents,
    tipsPerHourCents: centsPerHour(sum.netTipsCents, sum.minutes),
    tipsPerShiftCents: shifts.length === 0 ? null : roundDivSigned(sum.netTipsCents, shifts.length),
    realHourlyCents: centsPerHour(sum.takeHomeCents, sum.minutes),
  };
}

function monthRows(shifts: YearEndShift[]): MonthRow[] {
  return MONTH_SHORT.map((label, index) => {
    const month = index + 1;
    const inMonth = shifts.filter((shift) => Number(shift.shiftDate.slice(5, 7)) === month);
    const totals = yearTotals(inMonth);
    return {
      month,
      label,
      shifts: totals.shifts,
      minutes: totals.minutes,
      tipsBeforeTipOutCents: totals.tipsBeforeTipOutCents,
      tipOutPaidCents: totals.tipOutPaidCents,
      netTipsCents: totals.netTipsCents,
      takeHomeCents: totals.takeHomeCents,
    };
  });
}

/** Weekday with the best average net tips per shift. A weekday worked once or twice does not beat one worked three times or more. */
function bestWeekdayOf(shifts: YearEndShift[]): YearEndReport["bestWeekday"] {
  const rows = WEEKDAY_NAMES.map((name, weekday) => {
    const days = shifts.filter((shift) => weekdayIndex(shift.shiftDate) === weekday);
    const net = days.reduce((sum, shift) => sum + shift.netTipsCents, 0);
    return { weekday, name, shifts: days.length, avgNetTipsCents: days.length === 0 ? 0 : roundDivSigned(net, days.length) };
  }).filter((row) => row.shifts > 0);
  if (rows.length === 0) return null;
  const steady = rows.filter((row) => row.shifts >= 3);
  const pool = steady.length > 0 ? steady : rows;
  return pool.reduce((best, row) => (row.avgNetTipsCents > best.avgNetTipsCents ? row : best));
}

function roleRows(shifts: YearEndShift[]): RoleRow[] {
  const groups = new Map<string, { name: string; shifts: YearEndShift[] }>();
  for (const shift of shifts) {
    const name = shift.roleName.trim() === "" ? "No job title" : shift.roleName.trim();
    const key = name.toLowerCase();
    const group = groups.get(key) ?? { name, shifts: [] };
    group.shifts.push(shift);
    groups.set(key, group);
  }
  return [...groups.values()]
    .map((group) => ({ roleName: group.name, ...yearTotals(group.shifts) }))
    .sort((a, b) => b.takeHomeCents - a.takeHomeCents || a.roleName.localeCompare(b.roleName));
}

export function buildYearEndReport(allShifts: YearEndShift[], year: number): YearEndReport {
  const shifts = shiftsInYear(allShifts, year);
  const months = monthRows(shifts);
  const bestMonthRow = shifts.length === 0 ? null : months.filter((row) => row.shifts > 0).reduce((best, row) => (row.netTipsCents > best.netTipsCents ? row : best));
  return {
    year,
    isEmpty: shifts.length === 0,
    totals: yearTotals(shifts),
    months,
    bestMonth: bestMonthRow ? { month: bestMonthRow.month, label: MONTH_LONG[bestMonthRow.month - 1] ?? bestMonthRow.label, netTipsCents: bestMonthRow.netTipsCents } : null,
    bestWeekday: bestWeekdayOf(shifts),
    roles: roleRows(shifts),
  };
}

/** Bar heights from 0 to 1, by net tips. A month with no tips, or a loss after tip-out, is an empty bar. */
export function monthBarHeights(months: MonthRow[]): number[] {
  const top = Math.max(0, ...months.map((row) => row.netTipsCents));
  return months.map((row) => (top === 0 || row.netTipsCents <= 0 ? 0 : row.netTipsCents / top));
}

export type StubTipTotals = { stubs: number; cashTipsCents: number; cardTipsCents: number };

/** Tips written on pay stubs the owner scanned, by pay date (period end when there is none). */
export function stubTipsInYear(stubs: Pick<PayStub, "payDate" | "periodEnd" | "cashTipsCents" | "cardTipsCents">[], year: number): StubTipTotals {
  const inYear = stubs.filter((stub) => shiftYear(stub.payDate ?? stub.periodEnd) === year);
  return {
    stubs: inYear.length,
    cashTipsCents: inYear.reduce((sum, stub) => sum + stub.cashTipsCents, 0),
    cardTipsCents: inYear.reduce((sum, stub) => sum + stub.cardTipsCents, 0),
  };
}

export const TAX_NOTE =
  "For reference, not tax advice. On a W-2, box 7 is tips you reported to your employer and box 8 is allocated tips your employer added. Form 4137 is for tips you did not report to your employer. Compare these totals with your W-2 and your own records, and ask a tax preparer which numbers to use.";

export const YEAR_CSV_HEADER =
  "date,role,start,end,minutes,wage_per_hour,cash_tips,card_tips,guest_tips,tip_share,tip_out,net_tips,wage_earnings,take_home,notes";

/** Every shift that started in the year, oldest first. Cash and card are blank on shifts entered as one total. */
export function yearShiftsToCsv(allShifts: ShiftRecord[], year: number): string {
  const sorted = shiftsInYear(allShifts, year).sort((a, b) => a.shiftDate.localeCompare(b.shiftDate) || a.createdAt.localeCompare(b.createdAt));
  const lines = [YEAR_CSV_HEADER];
  for (const shift of sorted) {
    const split = shift.tipsMode === "split";
    lines.push(
      [
        shift.shiftDate,
        csvCell(shift.roleName),
        shift.startMinutes === null ? "" : formatClock(shift.startMinutes),
        shift.endMinutes === null ? "" : formatClock(shift.endMinutes),
        String(shift.durationMinutes),
        centsToPlain(shift.wageCents),
        split ? centsToPlain(shift.cashTipsCents ?? 0) : "",
        split ? centsToPlain(shift.cardTipsCents ?? 0) : "",
        centsToPlain(shift.guestTipsCents),
        centsToPlain(shift.tipShareCents),
        centsToPlain(shift.tipOutTotalCents),
        centsToPlain(shift.netTipsCents),
        centsToPlain(shift.wageEarningsCents),
        centsToPlain(shift.takeHomeCents),
        csvCell(shift.notes ?? ""),
      ].join(","),
    );
  }
  return lines.join("\n");
}

export function yearCsvFilename(profileName: string, year: number): string {
  const safe = profileName.replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "") || "shifts";
  return `apron-pocket-${safe}-${year}-tips.csv`;
}

type SummaryLine = { label: string; value: string; strong?: boolean };

/** The lines shared by the copyable text and the printable page. */
export function summaryLines(report: YearEndReport, stubs?: StubTipTotals): { heading: string; lines: SummaryLine[] }[] {
  const t = report.totals;
  const sections: { heading: string; lines: SummaryLine[] }[] = [
    {
      heading: "The year",
      lines: [
        { label: "Shifts", value: String(t.shifts) },
        { label: "Hours", value: formatHoursPhrase(t.minutes) },
        { label: "Hourly wages earned", value: formatMoney(t.wageEarningsCents) },
        { label: "Cash tips", value: formatMoney(t.cashTipsCents) },
        { label: "Card tips", value: formatMoney(t.cardTipsCents) },
        ...(t.unsplitTipsCents > 0 ? [{ label: "Tips entered as one total", value: formatMoney(t.unsplitTipsCents) }] : []),
        { label: "Tips from guests", value: formatMoney(t.guestTipsCents) },
        { label: "Tip-outs received", value: formatMoney(t.tipShareCents) },
        { label: "Total tips", value: formatMoney(t.tipsBeforeTipOutCents) },
        { label: "Tip-outs paid", value: formatMoney(t.tipOutPaidCents) },
        { label: "Net tips", value: formatMoney(t.netTipsCents) },
        { label: "Total before withholding", value: formatMoney(t.takeHomeCents), strong: true },
        { label: "Net tips per hour", value: formatRate(t.tipsPerHourCents) },
        { label: "Net tips per shift", value: t.tipsPerShiftCents == null ? "—" : formatMoney(t.tipsPerShiftCents) },
        ...(report.bestMonth ? [{ label: "Best month", value: `${report.bestMonth.label}, ${formatMoney(report.bestMonth.netTipsCents)} net tips` }] : []),
        ...(report.bestWeekday ? [{ label: "Best weekday", value: `${report.bestWeekday.name}, ${formatMoney(report.bestWeekday.avgNetTipsCents)} net tips per shift` }] : []),
      ],
    },
    {
      heading: "By month",
      lines: report.months.map((row) => ({
        label: row.label,
        value: row.shifts === 0 ? "No shifts" : `${row.shifts} ${row.shifts === 1 ? "shift" : "shifts"} · ${formatMoney(row.tipsBeforeTipOutCents)} tips · ${formatMoney(row.tipOutPaidCents)} tip-out · ${formatMoney(row.netTipsCents)} net`,
      })),
    },
  ];
  if (report.roles.length > 1) {
    sections.push({
      heading: "By job",
      lines: report.roles.map((role) => ({
        label: role.roleName,
        value: `${role.shifts} ${role.shifts === 1 ? "shift" : "shifts"} · ${formatMoney(role.netTipsCents)} net tips · ${formatMoney(role.takeHomeCents)} before withholding`,
      })),
    });
  }
  const tax: SummaryLine[] = [
    { label: "Tips from guests (cash and card)", value: formatMoney(t.guestTipsCents) },
    { label: "Tip-outs received", value: formatMoney(t.tipShareCents) },
    { label: "Total tips", value: formatMoney(t.tipsBeforeTipOutCents) },
    { label: "Tip-outs paid", value: formatMoney(t.tipOutPaidCents) },
    { label: "Net tips", value: formatMoney(t.netTipsCents) },
  ];
  if (stubs && stubs.stubs > 0) {
    tax.push({ label: `Tips on ${stubs.stubs} saved pay ${stubs.stubs === 1 ? "stub" : "stubs"} (cash declared)`, value: formatMoney(stubs.cashTipsCents) });
    tax.push({ label: "Tips on those pay stubs (card)", value: formatMoney(stubs.cardTipsCents) });
  }
  sections.push({ heading: "For your taxes", lines: tax });
  return sections;
}

/** Plain text a person can copy. Used where there is no print window. */
export function yearEndSummaryText(report: YearEndReport, profileName: string, stubs?: StubTipTotals): string {
  const out = [`Apron Pocket year-end tip report, ${report.year}`, profileName.trim() === "" ? "" : `Profile: ${profileName.trim()}`, ""].filter((line, index) => index !== 1 || line !== "");
  if (report.isEmpty) return [...out, `No shifts in ${report.year}.`].join("\n");
  for (const section of summaryLines(report, stubs)) {
    out.push(section.heading);
    for (const line of section.lines) out.push(`${line.label}: ${line.value}`);
    out.push("");
  }
  out.push(TAX_NOTE);
  return out.join("\n");
}

export function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** A one-page document to print or save as a PDF. The profile name is escaped, since it is typed by the owner. */
export function yearEndPrintHtml(report: YearEndReport, profileName: string, stubs?: StubTipTotals): string {
  const title = `Apron Pocket year-end tip report, ${report.year}`;
  const body = report.isEmpty
    ? `<p>No shifts in ${report.year}.</p>`
    : summaryLines(report, stubs)
        .map(
          (section) =>
            `<h2>${escapeHtml(section.heading)}</h2><table>${section.lines
              .map((line) => `<tr><td>${escapeHtml(line.label)}</td><td class="v${line.strong ? " s" : ""}">${escapeHtml(line.value)}</td></tr>`)
              .join("")}</table>`,
        )
        .join("");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>
body{font-family:system-ui,-apple-system,sans-serif;color:#1c1e17;max-width:720px;margin:24px auto;padding:0 16px;line-height:1.4}
h1{font-size:22px;margin:0 0 4px}h2{font-size:16px;margin:18px 0 6px;border-bottom:1px solid #ccc;padding-bottom:2px}
table{width:100%;border-collapse:collapse}td{padding:3px 0;vertical-align:top;font-size:14px}td.v{text-align:right}td.s{font-weight:700}
p.note{font-size:12px;margin-top:18px}
</style></head><body><h1>${escapeHtml(title)}</h1>${profileName.trim() === "" ? "" : `<div>${escapeHtml(profileName.trim())}</div>`}${body}<p class="note">${escapeHtml(TAX_NOTE)}</p></body></html>`;
}
