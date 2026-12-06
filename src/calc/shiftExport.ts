import { formatClock } from "./format";
import type { ShiftRecord } from "../domain/types";

/** Whole cents to "12.34" without going through floating point. */
export function centsToPlain(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(Math.round(cents));
  return `${sign}${Math.floor(abs / 100)}.${(abs % 100).toString().padStart(2, "0")}`;
}

/**
 * Quotes a cell when needed, and defuses spreadsheet formulas: a note that
 * starts with = + - or @ would otherwise run when the CSV is opened in Excel or Sheets.
 */
export function csvCell(value: string): string {
  let text = value;
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

/**
 * Cash and card are blank when guest tips were entered as one total, and sales is blank
 * when it wasn't entered, so a blank never reads as $0.
 */
export const SHIFT_CSV_HEADER =
  "date,role,start,end,minutes,hours,wage_per_hour,wage_earnings,guest_tips,cash_tips,card_tips,tip_share,sales,tip_out,net_tips,take_home,notes";

/** Oldest first, so the file reads like a notebook. All money in dollars. */
export function shiftsToCsv(shifts: ShiftRecord[]): string {
  const sorted = [...shifts].sort((a, b) => a.shiftDate.localeCompare(b.shiftDate) || a.createdAt.localeCompare(b.createdAt));
  const lines = [SHIFT_CSV_HEADER];
  for (const shift of sorted) {
    const split = shift.tipsMode === "split";
    lines.push(
      [
        shift.shiftDate,
        csvCell(shift.roleName),
        shift.startMinutes === null ? "" : formatClock(shift.startMinutes),
        shift.endMinutes === null ? "" : formatClock(shift.endMinutes),
        String(shift.durationMinutes),
        (shift.durationMinutes / 60).toFixed(2),
        centsToPlain(shift.wageCents),
        centsToPlain(shift.wageEarningsCents),
        centsToPlain(shift.guestTipsCents),
        split ? centsToPlain(shift.cashTipsCents ?? 0) : "",
        split ? centsToPlain(shift.cardTipsCents ?? 0) : "",
        centsToPlain(shift.tipShareCents),
        shift.salesCents == null ? "" : centsToPlain(shift.salesCents),
        centsToPlain(shift.tipOutTotalCents),
        centsToPlain(shift.netTipsCents),
        centsToPlain(shift.takeHomeCents),
        csvCell(shift.notes ?? ""),
      ].join(","),
    );
  }
  return lines.join("\n");
}

/** The calendar years that have shifts, newest first, for the CSV year choice. */
export function shiftYears(shifts: Pick<ShiftRecord, "shiftDate">[]): string[] {
  return [...new Set(shifts.map((shift) => shift.shiftDate.slice(0, 4)))].sort((a, b) => b.localeCompare(a));
}
