import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import type { BudgetLedger, CashChip } from "../../src/budget/types";
import {
  baselineIncome,
  billsDueInPeriod,
  budgetCsv,
  cashOnHand,
  drawFromBuffer,
  envelopeRemaining,
  leftAfterBills,
  realAfterExpenses,
  safeToSpend,
  surplusAboveBaseline,
  moveBuffer,
  taxJarCents,
  type BudgetBill,
} from "../../src/calc/budget";
import { addDays, todayCivil, WEEKDAY_SHORT, weekRange } from "../../src/calc/dates";
import { parseMoney, parsePercent } from "../../src/calc/money";
import { formatMoney, formatRate } from "../../src/calc/format";
import { periodTotals } from "../../src/calc/period";
import { canAdd, isPro } from "../../src/config/pro";
import type { SavingsGoal, ShiftRecord } from "../../src/domain/types";
import { getBudget, saveBudget } from "../../src/repo/budget";
import { commitTourSafe } from "../../src/welcome/tourDemo";
import { listGoals } from "../../src/repo/goals";
import { newId } from "../../src/repo/ids";
import { listShifts } from "../../src/repo/repository";
import { tell } from "../../src/ui/dialogs";
import { isWebDatabase } from "../../src/db/types";
import { useApp } from "../../src/state/AppState";
import { useTourDemo, useWorkingProfile } from "../../src/ui/TourDemo";
import { Button, Card, Chips, Field, Muted, Screen, Segment, Title } from "../../src/ui/components";
import { ProBadge } from "../../src/ui/ProBadge";
import { useTheme } from "../../src/ui/theme";
import { Text } from "../../src/ui/text";

export default function BudgetScreen() {
  // A profile switch must also discard drafts from the previous ledger.
  const profile = useWorkingProfile();
  return <ProfileBudget key={profile?.id} />;
}

function ProfileBudget() {
  const { db } = useApp();
  const activeProfile = useWorkingProfile();
  const demo = useTourDemo();
  const { palette } = useTheme();
  const [storedLedger, setLedger] = useState<BudgetLedger | null>(null);
  const [storedShifts, setShifts] = useState<ShiftRecord[]>([]);
  const [storedGoals, setGoals] = useState<SavingsGoal[]>([]);
  const [breakdown, setBreakdown] = useState(false);
  const [calendar, setCalendar] = useState(false);
  const [csv, setCsv] = useState<string | null>(null);
  const [billName, setBillName] = useState("");
  const [billAmount, setBillAmount] = useState("");
  const [billFrequency, setBillFrequency] = useState<"weekly" | "monthly" | "yearly">("monthly");
  const [dueDay, setDueDay] = useState("");
  const [weekday, setWeekday] = useState("5");
  const [dueMonth, setDueMonth] = useState("");
  const [envName, setEnvName] = useState("");
  const [envAmount, setEnvAmount] = useState("");
  const saving = useRef(false);
  const [failed, setFailed] = useState(false);
  const [envelopeId, setEnvelopeId] = useState("");
  const [spendAmount, setSpendAmount] = useState("");
  const [expenseAmount, setExpenseAmount] = useState("");
  const [cashAmount, setCashAmount] = useState("");
  const pro = isPro();

  const load = useCallback(async () => {
    if (!db || !activeProfile) return;
    try {
      if (isWebDatabase(db)) await db.refresh?.();
      const [budget, history, saved] = await Promise.all([
        getBudget(db, activeProfile.id),
        listShifts(db, activeProfile.id),
        listGoals(db, activeProfile.id),
      ]);
      setLedger(budget);
      setShifts(history);
      setGoals(saved);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [db, activeProfile]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const ledger = demo.active && demo.budget ? demo.budget : storedLedger;
  const shifts = demo.active ? demo.shifts : storedShifts;
  const goals = demo.active ? [] : storedGoals;
  if (failed && !demo.active) return (
    <Screen tipJar>
      <Title>Budget</Title>
      <Muted>Could not open your saved budget. Your records are unchanged.</Muted>
      <Button label="Retry" onPress={() => void load()} />
    </Screen>
  );
  if (!activeProfile || !ledger)
    return (
      <Screen tipJar>
        <Title>Budget</Title>
        <Card>
          <Muted>{activeProfile ? "Loading your budget…" : "No budget yet. Set up your profile first, then bills and safe-to-spend will show up here."}</Muted>
          {!activeProfile ? <Button label="Set up my profile" onPress={() => router.push("/onboarding")} /> : null}
        </Card>
      </Screen>
    );

  const today = todayCivil();
  const period = weekRange(today, activeProfile.weekStartsOn);
  const weekShifts = shifts.filter((shift) => shift.shiftDate >= period.start && shift.shiftDate <= period.end);
  const week = periodTotals(weekShifts);
  const recentWeeks = weekTotals(shifts, activeProfile.weekStartsOn).slice(0, 12);
  const baseline = baselineIncome(ledger.baselineMode, ledger.floorCents, recentWeeks);
  const income = weekShifts.length ? week.takeHomeCents : baseline;
  const due = billsDueInPeriod(ledger.bills, period.start, period.end);
  const billCents = due.reduce((sum, bill) => sum + bill.amountCents, 0);
  const tax = taxJarCents(income, ledger.taxBps);
  const weekSpends = ledger.spends.filter((spend) => spend.date >= period.start && spend.date <= period.end);
  const envelopeLeft = ledger.envelopes.reduce((sum, envelope) => {
    const spent = weekSpends.filter((spend) => spend.envelopeId === envelope.id).reduce((total, spend) => total + spend.cents, 0);
    return sum + envelopeRemaining(envelope.weeklyCents, spent);
  }, 0);
  const goalSetAside = goals.filter((goal) => goal.status === "active").reduce((sum, goal) => sum + goal.weeklySetAsideCents, 0);
  const transfer = ledger.bufferTransfer?.weekStart === period.start ? ledger.bufferTransfer.cents : 0;
  const safe = safeToSpend({
    incomeCents: income,
    billsCents: billCents,
    taxCents: tax,
    goalSetAsideCents: goalSetAside,
    envelopeRemainingCents: envelopeLeft,
    spentCents: weekSpends.reduce((sum, spend) => sum + spend.cents, 0),
    bufferTransferCents: transfer,
  });
  const left = leftAfterBills(income, billCents);
  const workExpenses = weekSpends.filter((spend) => spend.work).reduce((sum, spend) => sum + spend.cents, 0);
  const real = realAfterExpenses(week.takeHomeCents, workExpenses);
  const cash = cashOnHand(ledger, shifts);
  const held = cash.filter((chip) => !chip.deposited).reduce((sum, chip) => sum + chip.cents, 0);
  const surplus = surplusAboveBaseline(week.takeHomeCents, baseline);

  const sweep = Math.max(0, Math.min(surplus, safe.leftCents));
  const draw = drawFromBuffer(week.takeHomeCents, baseline, ledger.bufferCents).drawnCents;
  const selectedEnvelope = ledger.envelopes.find((item) => item.id === envelopeId);

  async function persist(next: BudgetLedger): Promise<boolean> {
    if (!db || !ledger || saving.current) return false;
    saving.current = true;
    try {
      return await commitTourSafe(demo.active, next, async () => {
        await saveBudget(db, next, ledger);
        setLedger(next);
        setCsv(null);
      });
    } catch {
      await load();
      await tell("Budget change wasn’t saved", "Check the latest budget and available storage, then try again. Another tab may have changed these records.");
      return false;
    } finally {
      saving.current = false;
    }
  }

  async function addBill(sinking: boolean) {
    if (!ledger) return;
    const cents = dollarsToCents(billAmount);
    if (!billName.trim() || cents <= 0) return;
    if (!canAdd("bills", ledger.bills.length, pro)) {
      router.push("/pro");
      return;
    }
    const frequency = sinking ? "yearly" : billFrequency;
    const monthDay = /^\d{1,2}$/.test(dueDay.trim()) ? Number(dueDay) : NaN;
    if (frequency !== "weekly" && (!Number.isInteger(monthDay) || monthDay < 1 || monthDay > 31)) return tell("Enter a day from 1 to 31.");
    const month = /^\d{1,2}$/.test(dueMonth.trim()) ? Number(dueMonth) : NaN;
    if (frequency === "yearly" && (!Number.isInteger(month) || month < 1 || month > 12)) return tell("Enter a month from 1 to 12.");
    const bill: BudgetBill = {
      id: newId(),
      name: billName.trim(),
      amountCents: cents,
      frequency,
      dueDay: frequency === "weekly" ? Math.min(6, Math.max(0, Math.round(Number(weekday) || 0))) : monthDay,
      dueMonth: frequency === "yearly" ? month : null,
      sinking,
    };
    if (!await persist({ ...ledger, bills: [...ledger.bills, bill] })) return;
    setBillName("");
    setBillAmount("");
  }

  return (
    <Screen tipJar>
      <Title>Budget</Title>
      <Muted>Built for weeks that are not the same size. Money stays on this device.</Muted>

      <Card>
        <Text style={{ color: palette.muted, fontWeight: "700" }}>Baseline for a slow week</Text>
        <Text style={{ color: palette.text, fontSize: 28, fontWeight: "800" }}>{formatMoney(baseline)}</Text>
        <Muted>
          {ledger.baselineMode === "floor"
            ? "Using the floor you set."
            : recentWeeks.length
              ? "The lower quarter of your recent weeks. A slow week still has to cover the bills."
              : "Log a few weeks and this becomes your slow-week average. Until then it uses your floor."}
        </Muted>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Button label="Slow weeks" kind={ledger.baselineMode === "percentile" ? "primary" : "secondary"} onPress={() => void persist({ ...ledger, baselineMode: "percentile" })} />
          <Button label="My floor" kind={ledger.baselineMode === "floor" ? "primary" : "secondary"} onPress={() => void persist({ ...ledger, baselineMode: "floor" })} />
        </View>
        {ledger.baselineMode === "floor" ? (
          <SavedNumberField
            key={ledger.profileId}
            label="Weekly floor"
            saved={ledger.floorCents > 0 ? String(ledger.floorCents / 100) : ""}
            onSave={(floorCents) => persist({ ...ledger, floorCents })}
          />
        ) : null}
        <Muted>
          This week’s earnings before withholding are {formatMoney(week.takeHomeCents)}. Surplus above the baseline is {formatMoney(surplus)}. The extra can go to the buffer or a goal.
        </Muted>
      </Card>

      <Card>
        <Text style={{ color: palette.muted, fontWeight: "700" }}>Left after this week’s bills</Text>
        <Text style={{ color: left >= 0 ? palette.text : palette.danger, fontSize: 28, fontWeight: "800" }}>{formatMoney(left)}</Text>
        <Muted>
          {weekShifts.length ? "Before withholding" : "Estimate using your baseline until you log a shift"} · {formatMoney(income)} minus {formatMoney(billCents)} due {period.start.slice(5)}–{period.end.slice(5)}.
        </Muted>
        {pro ? (
          <View style={{ gap: 8 }}>
            <ProBadge label="Pro · Safe to spend this week" />
            <Muted>This estimate subtracts bills, your tax jar, goals, purchases and remaining envelope money. Check your actual deposit before spending.</Muted>
            <Text style={{ color: safe.leftCents >= 0 ? palette.text : palette.danger, fontSize: 28, fontWeight: "800" }}>{formatMoney(safe.leftCents)}</Text>
            <Button label={breakdown ? "Hide breakdown" : "Why this number"} kind="secondary" onPress={() => setBreakdown((value) => !value)} />
            {breakdown ? (
              <View style={{ gap: 4 }}>
                <Line label="Income used" cents={safe.incomeCents} />
                <Line label="Bills due" cents={-safe.billsCents} />
                <Line label="Tax jar" cents={-safe.taxCents} />
                <Line label="Goal set-asides" cents={-safe.goalsCents} />
                <Line label="Spent this week including work expenses" cents={-safe.spentCents} />
                {transfer ? <Line label={transfer > 0 ? "Moved to buffer" : "Drawn from buffer"} cents={-transfer} /> : null}
                <Line label="Envelopes still to keep" cents={-safe.envelopesCents} />
              </View>
            ) : null}
          </View>
        ) : (
          <Button label="Pro · Safe to spend" kind="secondary" onPress={() => router.push("/pro")} />
        )}
      </Card>

      <Card>
        <Text style={{ color: palette.text, fontSize: 18, fontWeight: "800" }}>Bills</Text>
        <Muted>{pro ? "Bills due this pay period are marked." : "Bills due this pay period are marked. The free plan keeps up to 8."}</Muted>
        {ledger.bills.map((bill) => {
          const hits = due.some((item) => item.id === bill.id);
          return (
            <View key={bill.id} style={{ flexDirection: "row", justifyContent: "space-between", gap: 8, minHeight: 44, alignItems: "center" }}>
              <Text style={{ color: palette.text, flex: 1 }}>
                {bill.name} · {formatMoney(bill.amountCents)} · {describeDue(bill)}
                {bill.sinking ? ` · set aside ${formatMoney(Math.round(bill.amountCents / 52))}/week` : ""}
                {hits ? " · due this pay period" : ""}
              </Text>
              <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${bill.name}`} onPress={() => void persist({ ...ledger, bills: ledger.bills.filter((item) => item.id !== bill.id) })}>
                <Text style={{ color: palette.danger, fontWeight: "700" }}>Remove</Text>
              </Pressable>
            </View>
          );
        })}
        <Field label="Bill name" value={billName} onChangeText={setBillName} keyboard="default" />
        <Field label="Amount" hint={moneyHint(billAmount)} value={billAmount} onChangeText={setBillAmount} />
        <Segment
          value={billFrequency}
          options={[
            { value: "weekly", label: "Weekly" },
            { value: "monthly", label: "Monthly" },
            { value: "yearly", label: "Yearly" },
          ]}
          onChange={setBillFrequency}
        />
        {billFrequency === "weekly" ? (
          <Chips value={weekday} onChange={setWeekday} options={WEEKDAY_SHORT.map((label, index) => ({ value: String(index), label }))} />
        ) : (
          <Field label="Day of the month" value={dueDay} onChangeText={setDueDay} />
        )}
        {billFrequency === "yearly" ? <Field label="Month (1–12)" value={dueMonth} onChangeText={setDueMonth} /> : null}
        <Button label={canAdd("bills", ledger.bills.length, pro) ? "Add " + billFrequency + " bill" : "Bill limit on the free plan"} onPress={() => addBill(false)} />
        {pro && billFrequency === "yearly" ? <Button label="Add as a sinking fund" kind="secondary" onPress={() => addBill(true)} /> : null}
      </Card>

      <Card>
        <Text style={{ color: palette.text, fontSize: 18, fontWeight: "800" }}>Cash wallet</Text>
        <Muted>Split shifts include shared tips and subtract cash tip-outs. Cash on hand after deposits and shortfalls · {formatMoney(held)}.</Muted>
        {cash.filter((chip) => !chip.deposited).map((chip) => (
          <Pressable
            key={chip.id}
            accessibilityRole="button"
            accessibilityLabel={chip.cents < 0 ? "Mark shortfall covered" : `Mark ${formatMoney(chip.cents)} deposited`}
            onPress={() => void persist(markDeposited(ledger, chip))}
            style={{ minHeight: 44, justifyContent: "center" }}
          >
            <Text style={{ color: palette.text }}>{formatMoney(chip.cents)} · {chip.date} · {chip.cents < 0 ? "tap when covered" : "tap when deposited"}</Text>
          </Pressable>
        ))}
        <Field label="Cash to add" hint={moneyHint(cashAmount)} value={cashAmount} onChangeText={setCashAmount} />
        <Button
          label="Add cash still in my pocket"
          kind="secondary"
          onPress={async () => {
            const cents = dollarsToCents(cashAmount);
            if (cents <= 0) return;
            if (!await persist({ ...ledger, cash: [...ledger.cash, { id: newId(), shiftId: null, cents, deposited: false, date: today }] })) return;
            setCashAmount("");
          }}
        />
      </Card>

      <Card>
        <Text style={{ color: palette.text, fontSize: 18, fontWeight: "800" }}>Tax jar</Text>
        <Muted>Set aside {ledger.taxBps / 100}% of this week: {formatMoney(tax)}. Not tax advice. A jar is a reminder, not a filing.</Muted>
        <SavedNumberField
          key={ledger.profileId}
          label="Percent of the week"
          saved={ledger.taxBps > 0 ? String(ledger.taxBps / 100) : ""}
          percent
          onSave={(taxBps) => persist({ ...ledger, taxBps })}
        />
      </Card>

      <Card>
        <Text style={{ color: palette.text, fontSize: 18, fontWeight: "800" }}>Envelopes</Text>
        <Muted>Set a weekly amount, then choose where each purchase belongs.</Muted>
        {ledger.envelopes.map((envelope) => {
          const spent = weekSpends.filter((spend) => spend.envelopeId === envelope.id).reduce((sum, spend) => sum + spend.cents, 0);
          return (
            <Text key={envelope.id} style={{ color: palette.text }}>
              {envelope.name}: {formatMoney(envelopeRemaining(envelope.weeklyCents, spent))} left of {formatMoney(envelope.weeklyCents)}
            </Text>
          );
        })}
        <Field label="Envelope" value={envName} onChangeText={setEnvName} keyboard="default" />
        <Field label="Weekly amount" hint={moneyHint(envAmount)} value={envAmount} onChangeText={setEnvAmount} />
        <Button
          label={canAdd("envelopes", ledger.envelopes.length, pro) ? "Add envelope" : "Envelope limit on the free plan"}
          onPress={async () => {
            if (!canAdd("envelopes", ledger.envelopes.length, pro)) {
              router.push("/pro");
              return;
            }
            if (!envName.trim() || dollarsToCents(envAmount) <= 0) return;
            if (!await persist({
              ...ledger,
              envelopes: [...ledger.envelopes, { id: newId(), name: envName.trim(), weeklyCents: dollarsToCents(envAmount) }],
            })) return;
            setEnvName("");
            setEnvAmount("");
          }}
        />
        {ledger.envelopes.length ? (
          <>
            <Muted>Charge this purchase to</Muted>
            <Chips value={selectedEnvelope?.id ?? ""} onChange={setEnvelopeId} options={[
              { value: "", label: "Outside envelopes" },
              ...ledger.envelopes.map((item) => ({ value: item.id, label: item.name })),
            ]} />
          </>
        ) : null}
        <Field label="Spend this week" hint={moneyHint(spendAmount)} value={spendAmount} onChangeText={setSpendAmount} />
        <Button
          label="Log a spend"
          kind="secondary"
          onPress={async () => {
            const cents = dollarsToCents(spendAmount);
            if (cents <= 0) return;
            if (!await persist({
              ...ledger,
              spends: [...ledger.spends, { id: newId(), envelopeId: selectedEnvelope?.id ?? null, name: selectedEnvelope?.name ?? "Spend", cents, date: today, work: false, category: "general" }],
            })) return;
            setSpendAmount("");
          }}
        />
      </Card>

      {pro ? (
        <>
          <Card>
            <ProBadge label="Pro · Slow-week buffer" />
            <Text style={{ color: palette.text, fontSize: 22, fontWeight: "800" }}>{formatMoney(ledger.bufferCents)}</Text>
            <Muted>This records a set-aside in your budget. No money moves between bank accounts.</Muted>
            {transfer ? (
              <>
                <Muted>{formatMoney(Math.abs(transfer))} {transfer > 0 ? "saved" : "drawn"} this week.</Muted>
                <Button label="Undo this week’s transfer" kind="secondary" onPress={() => void persist(moveBuffer(ledger, period.start, 0))} />
              </>
            ) : weekShifts.length ? (
              <>
                <Button label={"Set aside " + formatMoney(sweep) + " from this week’s surplus"} disabled={!sweep} onPress={() => void persist(moveBuffer(ledger, period.start, sweep))} />
                <Button label={"Draw " + formatMoney(draw) + " toward the baseline"} disabled={!draw} kind="secondary" onPress={() => void persist(moveBuffer(ledger, period.start, -draw))} />
              </>
            ) : <Muted>Log a shift to calculate this week’s surplus or shortfall.</Muted>}
          </Card>
          <Card>
            <ProBadge label="Pro · Cash-flow calendar" />
            <Muted>Bills against payday. A week that cannot cover a bill before payday is marked.</Muted>
            <Button label={calendar ? "Hide calendar" : "Show the next four weeks"} kind="secondary" onPress={() => setCalendar((value) => !value)} />
            {calendar
              ? Array.from({ length: 4 }, (_, index) => {
                  const start = addDays(period.start, index * 7);
                  const end = addDays(start, 6);
                  const hits = billsDueInPeriod(ledger.bills, start, end);
                  const dueCents = hits.reduce((sum, bill) => sum + bill.amountCents, 0);
                  const short = dueCents > baseline;
                  return (
                    <Text key={start} style={{ color: short ? palette.danger : palette.text }}>
                      {start.slice(5)}–{end.slice(5)} payday {end.slice(5)} · {hits.map((bill) => bill.name).join(", ") || "no bills"}
                      {short ? " · may not clear" : ""}
                    </Text>
                  );
                })
              : null}
            <Pressable accessibilityRole="button" onPress={() => void persist({ ...ledger, reminders: !ledger.reminders })} style={{ minHeight: 44, justifyContent: "center" }}>
              <Text style={{ color: palette.text }}>{ledger.reminders ? "Bill reminder on" : "Bill reminder off"} · shown on the calendar the day before</Text>
            </Pressable>
          </Card>
          <Card>
            <ProBadge label="Pro · Work expenses" />
            <Muted>
              Earnings before withholding after {formatMoney(workExpenses)} in work expenses · {formatMoney(real)}
              {week.minutes > 0 ? ` · ${formatRate(Math.round((real * 60) / week.minutes))}` : ""}.
            </Muted>
            <Field label="Work expense" hint={moneyHint(expenseAmount)} value={expenseAmount} onChangeText={setExpenseAmount} />
            <Button
              label="Subtract from this week"
              onPress={async () => {
                const cents = dollarsToCents(expenseAmount);
                if (cents <= 0) return;
                if (!await persist({
                  ...ledger,
                  spends: [...ledger.spends, { id: newId(), envelopeId: null, name: "Work expense", cents, date: today, work: true, category: "work" }],
                })) return;
                setExpenseAmount("");
              }}
            />
          </Card>
          <Card>
            <ProBadge label="Pro · Report" />
            <Button
              label="Build a CSV you can copy"
              kind="secondary"
              onPress={() =>
                setCsv(
                  budgetCsv([
                    ...ledger.bills.map((bill) => ({ type: "bill", date: period.start, name: bill.name, cents: bill.amountCents })),
                    ...ledger.spends.map((spend) => ({ type: spend.work ? "work" : "spend", date: spend.date, name: spend.name, cents: spend.cents })),
                    ...ledger.cash.map((chip) => ({ type: chip.deposited ? "deposited" : "cash", date: chip.date, name: "Cash", cents: chip.cents })),
                  ]),
                )
              }
            />
            {csv ? (
              <Text selectable style={{ color: palette.text }}>
                {csv}
              </Text>
            ) : null}
          </Card>
        </>
      ) : (
        <Button label="See Pro" onPress={() => router.push("/pro")} />
      )}
    </Screen>
  );
}

function Line({ label, cents }: { label: string; cents: number }) {
  const { palette } = useTheme();
  return (
    <Text style={{ color: palette.text }}>
      {label}: {formatMoney(cents)}
    </Text>
  );
}

function weekTotals(shifts: ShiftRecord[], weekStartsOn: number): number[] {
  const byWeek = new Map<string, ShiftRecord[]>();
  for (const shift of shifts) {
    const range = weekRange(shift.shiftDate, weekStartsOn);
    const list = byWeek.get(range.start) ?? [];
    list.push(shift);
    byWeek.set(range.start, list);
  }
  return [...byWeek.entries()]
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .map(([, week]) => periodTotals(week).takeHomeCents);
}

function markDeposited(ledger: BudgetLedger, chip: CashChip): BudgetLedger {
  if (ledger.cash.some((item) => item.id === chip.id)) {
    return { ...ledger, cash: ledger.cash.map((item) => (item.id === chip.id ? { ...item, deposited: true } : item)) };
  }
  return { ...ledger, cash: [...ledger.cash, { ...chip, id: chip.shiftId ? `cash-${chip.shiftId}` : newId(), deposited: true }] };
}

function describeDue(bill: BudgetBill): string {
  if (bill.frequency === "weekly") return `weekly ${WEEKDAY_SHORT[bill.dueDay] ?? ""}`.trim();
  if (bill.frequency === "yearly") return `yearly month ${bill.dueMonth ?? "?"} day ${bill.dueDay}`;
  return `monthly day ${bill.dueDay}`;
}

function moneyHint(text: string): string | undefined {
  const parsed = parseMoney(text);
  if (parsed.status === "blank" || parsed.status === "ok") return undefined;
  return "Enter a positive amount like 12.50 or 12,50.";
}

function dollarsToCents(text: string): number {
  const parsed = parseMoney(text);
  return parsed.status === "ok" ? parsed.cents : 0;
}

/** A partial decimal or invalid suffix must never change a stored planning number. */
function SavedNumberField({ label, saved, percent, onSave }: {
  label: string;
  saved: string;
  percent?: boolean;
  onSave: (value: number) => Promise<boolean>;
}) {
  const [text, setText] = useState(saved);
  useEffect(() => { setText(saved); }, [saved]);
  const parsed = percent ? parsePercent(text) : parseMoney(text);
  const value = parsed.status === "blank" ? 0 : parsed.status !== "ok" ? null
    : "basisPoints" in parsed ? parsed.basisPoints <= 10000 ? parsed.basisPoints : null : parsed.cents;
  const hint = value != null ? undefined : percent ? "Enter a percentage from 0 to 100." : "Enter an amount like 12.50 or 12,50.";
  return (
    <>
      <Field label={label} value={text} hint={hint} onChangeText={setText} />
      {text !== saved ? (
        <Button
          label={percent ? "Save percentage" : "Save weekly floor"}
          disabled={value == null}
          onPress={async () => {
            if (value != null && await onSave(value)) setText(value ? String(value / 100) : "");
          }}
        />
      ) : null}
    </>
  );
}
