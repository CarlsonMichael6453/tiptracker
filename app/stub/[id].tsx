import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Image, Pressable } from "react-native";
import { formatHours } from "../../src/calc/payStub";
import { speakMoney } from "../../src/calc/tipJar";
import type { PayStub } from "../../src/domain/types";
import { deletePayStub, getPayStub, removeStubPhoto } from "../../src/repo/payStubs";
import { useApp } from "../../src/state/AppState";
import { Screen } from "../../src/ui/components";
import { ask } from "../../src/ui/dialogs";
import { useTheme } from "../../src/ui/theme";
import { Text } from "../../src/ui/text";

export default function PayStubDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { db } = useApp();
  const { palette } = useTheme();
  const [stub, setStub] = useState<PayStub | null>(null);

  const [reveal, setReveal] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!db || !id) return;
    let current = true;
    setReveal(false);
    setStub(null);
    setError("");
    void getPayStub(db, id).then((result) => {
      if (current) setStub(result);
      if (current && !result) setError("This pay stub is no longer saved.");
    }).catch(() => { if (current) setError("Could not load this pay stub. Try again."); });
    return () => { current = false; };
  }, [db, id]);

  if (!stub || !db) return <Screen withHeader><Text style={{ color: palette.text }}>{error || "Opening pay stub…"}</Text></Screen>;
  const remove = async (photoOnly: boolean) => {
    const yes = await ask({
      title: photoOnly ? "Remove the saved photo?" : "Delete this pay stub?",
      message: photoOnly
        ? "The numbers stay in your ledger. Earlier backups and the original photo are unchanged."
        : "This deletes the numbers and any saved photo from this ledger. Earlier backups are unchanged.",
      cancel: "Cancel",
      confirm: photoOnly ? "Remove photo" : "Delete stub",
      destructive: true,
    });
    if (!yes) return;
    setError("");
    try {
      if (photoOnly) {
        await removeStubPhoto(db, stub.id);
        setReveal(false);
        setStub({ ...stub, photoDataUrl: null });
      } else {
        await deletePayStub(db, stub.id);
        if (router.canGoBack()) router.back();
        else router.replace("/stub");
      }
    } catch {
      setError("Could not save that change. Check free space and try again.");
    }
  };
  const taxes = stub.taxes.reduce((sum, line) => sum + line.cents, 0);
  return (
    <Screen withHeader>
      <Text style={{ color: palette.text, fontSize: 20, fontWeight: "800" }}>{stub.periodStart} – {stub.periodEnd}</Text>
      <Text style={{ color: palette.muted }}>Pay date {stub.payDate ?? "not listed"}</Text>
      <Text style={{ color: palette.text }}>Regular {formatHours(stub.regularMinutes / 60)} hrs · overtime {formatHours(stub.overtimeMinutes / 60)}</Text>
      <Text style={{ color: palette.text }}>Rate {speakMoney(stub.hourlyRateCents)} · gross wages {speakMoney(stub.grossWagesCents)}</Text>
      <Text style={{ color: palette.text }}>Cash tips declared {speakMoney(stub.cashTipsCents)} · card tips {speakMoney(stub.cardTipsCents)}</Text>
      <Text style={{ color: palette.text, fontWeight: "700" }}>Taxes {speakMoney(taxes)}</Text>
      {stub.taxes.map((line) => (
        <Text key={line.name} style={{ color: palette.muted }}>{line.name} {speakMoney(line.cents)}</Text>
      ))}
      <Text style={{ color: palette.text }}>Other deductions {speakMoney(stub.otherDeductionsCents)}</Text>
      <Text style={{ color: palette.text, fontWeight: "800", fontSize: 22 }}>Net {speakMoney(stub.netPayCents)}</Text>
      <Text style={{ color: palette.muted }}>Net pay is what’s left after taxes and other deductions. Cash tips you already kept are not in the deposit.</Text>
      <Text style={{ color: palette.faint, fontSize: 13 }}>This is a personal record, not tax or legal advice. If something looks off, ask your manager or payroll.</Text>
      {stub.photoDataUrl ? (
        <>
          <Text style={{ color: palette.muted }}>The saved photo is included in full backups.</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: reveal }}
            onPress={() => setReveal((value) => !value)}
            style={{ minHeight: 48, justifyContent: "center" }}
          >
            <Text style={{ color: palette.text, fontWeight: "700" }}>{reveal ? "Hide saved photo" : "Show saved photo"}</Text>
          </Pressable>
          {reveal ? (
            <Image accessibilityLabel="Saved pay stub photo" source={{ uri: stub.photoDataUrl }} resizeMode="contain" style={{ width: "100%", height: 320 }} />
          ) : null}
          <Pressable accessibilityRole="button" onPress={() => void remove(true)} style={{ minHeight: 48, justifyContent: "center" }}>
            <Text style={{ color: palette.danger, fontWeight: "700" }}>Remove saved photo</Text>
          </Pressable>
        </>
      ) : null}
      {error ? <Text accessibilityRole="alert" style={{ color: palette.danger }}>{error}</Text> : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Delete pay stub"
        onPress={() => void remove(false)}
        style={{ minHeight: 48, borderRadius: 14, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: palette.danger }}
      >
        <Text style={{ color: palette.danger, fontWeight: "700" }}>Delete stub</Text>
      </Pressable>
    </Screen>
  );
}
