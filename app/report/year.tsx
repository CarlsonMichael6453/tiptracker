import { useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Platform, View } from "react-native";
import { defaultReportYear, buildYearEndReport, monthBarHeights, reportYears, stubTipsInYear, TAX_NOTE, yearCsvFilename, yearEndPrintHtml, yearEndSummaryText, yearShiftsToCsv, type StubTipTotals } from "../../src/calc/yearEnd";
import { todayCivil } from "../../src/calc/dates";
import { formatHoursPhrase, formatMoney, formatRate } from "../../src/calc/format";
import type { ShiftRecord } from "../../src/domain/types";
import { listPayStubs } from "../../src/repo/payStubs";
import { listShifts } from "../../src/repo/repository";
import { useApp } from "../../src/state/AppState";
import { Button, Card, Chips, Muted, Screen, Title } from "../../src/ui/components";
import { useTheme } from "../../src/ui/theme";
import { Text } from "../../src/ui/text";

type WebGlobals = typeof globalThis & {
  document?: { createElement: (tag: string) => { href: string; download: string; click: () => void } };
  Blob?: new (parts: string[], options?: { type: string }) => object;
  URL?: { createObjectURL: (blob: object) => string; revokeObjectURL: (url: string) => void };
  open?: (url?: string, target?: string) => { document: { write: (html: string) => void; close: () => void }; focus: () => void; print: () => void } | null;
};

/** Browser-only file download. Native has no share-sheet dependency in this app, so it shows copyable text instead. */
function downloadOnWeb(text: string, filename: string, mime: string): boolean {
  if (Platform.OS !== "web") return false;
  const g = globalThis as WebGlobals;
  if (!g.document || !g.Blob || !g.URL) return false;
  const url = g.URL.createObjectURL(new g.Blob([text], { type: mime }));
  const link = g.document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  g.URL.revokeObjectURL(url);
  return true;
}

/** Opens a clean page in a new tab and the print box. Falls back to saving the page as a file when the browser blocks the tab. */
function printOnWeb(html: string, filename: string): boolean {
  if (Platform.OS !== "web") return false;
  const g = globalThis as WebGlobals;
  const win = g.open ? g.open("", "_blank") : null;
  if (!win) return downloadOnWeb(html, filename, "text/html;charset=utf-8");
  win.document.write(html);
  win.document.close();
  win.focus();
  win.print();
  return true;
}

export default function YearEndReport() {
  const router = useRouter();
  const { db, activeProfile } = useApp();
  const { palette } = useTheme();
  const today = todayCivil();
  const [year, setYear] = useState(() => defaultReportYear(today));
  const [shifts, setShifts] = useState<ShiftRecord[] | null>(null);
  const [stubs, setStubs] = useState<Awaited<ReturnType<typeof listPayStubs>>>([]);
  const [copyText, setCopyText] = useState("");

  useEffect(() => {
    if (!db || !activeProfile) return;
    let live = true;
    void Promise.all([listShifts(db, activeProfile.id), listPayStubs(db, activeProfile.id)]).then(([rows, stubRows]) => {
      if (!live) return;
      setShifts(rows);
      setStubs(stubRows);
    });
    return () => {
      live = false;
    };
  }, [db, activeProfile]);

  const years = useMemo(() => reportYears(shifts ?? [], today), [shifts, today]);
  const report = useMemo(() => buildYearEndReport(shifts ?? [], year), [shifts, year]);
  const stubTips: StubTipTotals = useMemo(() => stubTipsInYear(stubs, year), [stubs, year]);
  const heights = useMemo(() => monthBarHeights(report.months), [report]);

  if (!activeProfile)
    return (
      <Screen withHeader>
        <Title>Year-end report</Title>
        <Card>
          <Text style={{ color: palette.text, fontSize: 16, lineHeight: 22 }}>Set up your profile and log a shift, and your year-end report will show up here.</Text>
          <Button label="Set up my profile" onPress={() => router.push("/onboarding")} />
        </Card>
      </Screen>
    );

  const t = report.totals;
  const profileName = activeProfile.name;
  const filename = (ext: string) => yearCsvFilename(profileName, year).replace(/\.csv$/, ext);

  return (
    <Screen withHeader>
      <Title>Year-end report</Title>
      <Chips value={String(year)} onChange={(value) => { setYear(Number(value)); setCopyText(""); }} options={years.map((y) => ({ value: String(y), label: String(y) }))} />
      {shifts === null ? (
        <Card>
          <Muted>Loading your shifts…</Muted>
        </Card>
      ) : report.isEmpty ? (
        <Card>
          <Text style={{ color: palette.text, fontSize: 18, fontWeight: "700" }}>No shifts in {year}.</Text>
          <Text style={{ color: palette.text, fontSize: 16, lineHeight: 22 }}>Pick another year above, or log a shift and come back.</Text>
        </Card>
      ) : (
        <>
          <Card>
            <Text style={{ color: palette.text, fontSize: 18, fontWeight: "700" }}>Totals for {year}</Text>
            <Row label="Shifts" value={String(t.shifts)} />
            <Row label="Hours" value={formatHoursPhrase(t.minutes)} />
            <Row label="Hourly wages earned" value={formatMoney(t.wageEarningsCents)} />
            <Row label="Cash tips" value={formatMoney(t.cashTipsCents)} />
            <Row label="Card tips" value={formatMoney(t.cardTipsCents)} />
            {t.unsplitTipsCents > 0 ? <Row label="Tips entered as one total" value={formatMoney(t.unsplitTipsCents)} /> : null}
            <Row label="Tip-outs received" value={formatMoney(t.tipShareCents)} />
            <Row label="Total tips" value={formatMoney(t.tipsBeforeTipOutCents)} />
            <Row label="Tip-outs paid" value={formatMoney(t.tipOutPaidCents)} />
            <Row label="Net tips" value={formatMoney(t.netTipsCents)} />
            <Row label="Total take-home" value={formatMoney(t.takeHomeCents)} strong />
          </Card>

          <Card>
            <Text style={{ color: palette.text, fontSize: 18, fontWeight: "700" }}>Averages</Text>
            <Row label="Net tips per hour" value={formatRate(t.tipsPerHourCents)} />
            <Row label="Net tips per shift" value={t.tipsPerShiftCents == null ? "—" : formatMoney(t.tipsPerShiftCents)} />
            <Row label="Real hourly" value={formatRate(t.realHourlyCents)} />
            {report.bestMonth ? <Row label="Best month" value={`${report.bestMonth.label}, ${formatMoney(report.bestMonth.netTipsCents)}`} /> : null}
            {report.bestWeekday ? <Row label="Best weekday" value={`${report.bestWeekday.name}, ${formatMoney(report.bestWeekday.avgNetTipsCents)} a shift`} /> : null}
            <Text style={{ color: palette.text, fontSize: 13, lineHeight: 18 }}>
              Net tips are tips after tip-out. Best month is the most net tips. Best weekday is the highest average net tips per shift, counting only weekdays you worked at least 3 times when you have any.
            </Text>
          </Card>

          <Card>
            <Text style={{ color: palette.text, fontSize: 18, fontWeight: "700" }}>Net tips by month</Text>
            <View accessibilityLabel={`Bar chart of net tips by month, ${year}`} style={{ flexDirection: "row", alignItems: "flex-end", gap: 4, height: 140 }}>
              {report.months.map((row, index) => (
                <View key={row.month} style={{ flex: 1, height: "100%", justifyContent: "flex-end" }}>
                  <View
                    accessibilityLabel={`${row.label}: ${formatMoney(row.netTipsCents)} net tips`}
                    style={{ height: Math.max(heights[index] * 128, heights[index] > 0 ? 3 : 0), backgroundColor: palette.accent, borderTopLeftRadius: 3, borderTopRightRadius: 3 }}
                  />
                </View>
              ))}
            </View>
            <View style={{ flexDirection: "row", gap: 4 }}>
              {report.months.map((row) => (
                <Text key={row.month} style={{ flex: 1, textAlign: "center", color: palette.text, fontSize: 10 }}>
                  {row.label.slice(0, 1)}
                </Text>
              ))}
            </View>
          </Card>

          <Card>
            <Text style={{ color: palette.text, fontSize: 18, fontWeight: "700" }}>By month</Text>
            <View style={{ flexDirection: "row", gap: 6 }}>
              <Cell text="Month" flex={1.1} bold />
              <Cell text="Shifts" flex={0.8} bold right />
              <Cell text="Tips" flex={1.3} bold right />
              <Cell text="Tip-out" flex={1.2} bold right />
              <Cell text="Net" flex={1.3} bold right />
            </View>
            {report.months.map((row) => (
              <View key={row.month} style={{ flexDirection: "row", gap: 6, paddingVertical: 2 }}>
                <Cell text={row.label} flex={1.1} />
                <Cell text={row.shifts === 0 ? "—" : String(row.shifts)} flex={0.8} right />
                <Cell text={row.shifts === 0 ? "—" : formatMoney(row.tipsBeforeTipOutCents)} flex={1.3} right />
                <Cell text={row.shifts === 0 ? "—" : formatMoney(row.tipOutPaidCents)} flex={1.2} right />
                <Cell text={row.shifts === 0 ? "—" : formatMoney(row.netTipsCents)} flex={1.3} right />
              </View>
            ))}
          </Card>

          {report.roles.length > 1 ? (
            <Card>
              <Text style={{ color: palette.text, fontSize: 18, fontWeight: "700" }}>By job</Text>
              {report.roles.map((role) => (
                <View key={role.roleName} style={{ paddingVertical: 4 }}>
                  <Text style={{ color: palette.text, fontWeight: "700" }}>{role.roleName}</Text>
                  <Text style={{ color: palette.text }}>
                    {`${role.shifts} ${role.shifts === 1 ? "shift" : "shifts"} · ${formatHoursPhrase(role.minutes)} · ${formatMoney(role.netTipsCents)} net tips · ${formatMoney(role.takeHomeCents)} take-home`}
                  </Text>
                </View>
              ))}
            </Card>
          ) : null}

          <Card>
            <Text style={{ color: palette.text, fontSize: 18, fontWeight: "700" }}>For your taxes</Text>
            <Text style={{ color: palette.text, fontSize: 15, lineHeight: 21 }}>
              Your logged tips for {year}, to compare with your W-2 and your own records.
            </Text>
            <Row label="Tips from guests" value={formatMoney(t.guestTipsCents)} />
            <Row label="Tip-outs received" value={formatMoney(t.tipShareCents)} />
            <Row label="Total tips" value={formatMoney(t.tipsBeforeTipOutCents)} strong />
            <Row label="Tip-outs paid" value={formatMoney(t.tipOutPaidCents)} />
            <Row label="Net tips" value={formatMoney(t.netTipsCents)} />
            {stubTips.stubs > 0 ? (
              <>
                <Row label={`Tips on ${stubTips.stubs} scanned pay ${stubTips.stubs === 1 ? "stub" : "stubs"}, cash`} value={formatMoney(stubTips.cashTipsCents)} />
                <Row label="Tips on those stubs, card" value={formatMoney(stubTips.cardTipsCents)} />
              </>
            ) : null}
            <Text style={{ color: palette.text, fontSize: 14, lineHeight: 20 }}>{TAX_NOTE}</Text>
          </Card>

          <Card>
            <Text style={{ color: palette.text, fontSize: 18, fontWeight: "700" }}>Save or print</Text>
            <Button
              label={`Make a CSV of ${year}`}
              kind="secondary"
              onPress={() => {
                const csv = yearShiftsToCsv(shifts ?? [], year);
                if (!downloadOnWeb(csv, yearCsvFilename(profileName, year), "text/csv;charset=utf-8")) setCopyText(csv);
              }}
            />
            {Platform.OS === "web" ? (
              <Button label="Print or save as PDF" kind="secondary" onPress={() => void printOnWeb(yearEndPrintHtml(report, profileName, stubTips), filename(".html"))} />
            ) : (
              <Button label="Show a summary I can copy" kind="secondary" onPress={() => setCopyText(yearEndSummaryText(report, profileName, stubTips))} />
            )}
            {copyText ? (
              <Text selectable style={{ color: palette.text, fontSize: 12 }}>
                {copyText}
              </Text>
            ) : null}
          </Card>
        </>
      )}
    </Screen>
  );
}

function Row({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  const { palette } = useTheme();
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12, minHeight: 28, alignItems: "center" }}>
      <Text style={{ color: palette.text, fontSize: strong ? 17 : 15, flexShrink: 1 }}>{label}</Text>
      <Text style={{ color: strong ? palette.accent : palette.text, fontSize: strong ? 20 : 16, fontWeight: "700" }}>{value}</Text>
    </View>
  );
}

function Cell({ text, flex, bold = false, right = false }: { text: string; flex: number; bold?: boolean; right?: boolean }) {
  const { palette } = useTheme();
  return <Text style={{ flex, color: palette.text, fontSize: 13, fontWeight: bold ? "700" : "400", textAlign: right ? "right" : "left" }}>{text}</Text>;
}
