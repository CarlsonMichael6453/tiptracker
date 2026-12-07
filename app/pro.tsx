import { useState } from "react";
import { Pressable, View } from "react-native";
import { todayCivil } from "../src/calc/dates";
import {
  FREE_FEATURES,
  lifetimePurchaseNote,
  planButtonLabel,
  planHasTrial,
  PRO_FEATURES,
  PRO_OPEN,
  PRO_OPEN_NOTE,
  PRO_PRICES,
  PURCHASES_OFF,
  TRIAL_CANCEL_NOTE,
  trialOffer,
  type ProPlan,
} from "../src/config/pro";
import { Button, Screen } from "../src/ui/components";
import { useTheme } from "../src/ui/theme";
import { Text } from "../src/ui/text";

const PLANS: { id: ProPlan; price: string }[] = [
  { id: "month", price: PRO_PRICES.month },
  { id: "year", price: PRO_PRICES.year },
  { id: "lifetime", price: PRO_PRICES.lifetime },
];

export default function ProScreen() {
  return PRO_OPEN ? <OpenPro /> : <PlanPicker />;
}

/** No checkout yet: what Pro adds and what it costs, with no buy button. */
function OpenPro() {
  const { palette } = useTheme();
  return (
    <Screen withHeader>
      <Text style={{ color: palette.text, fontSize: 28, fontWeight: "800" }}>Pro</Text>
      <Text style={{ color: palette.muted, fontSize: 16, lineHeight: 22 }}>
        Free keeps the ledger. Pro adds the planning tools for weeks that change size.
      </Text>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Column title="Free" lines={FREE_FEATURES} />
        <Column title="Pro" lines={PRO_FEATURES.map((item) => item.name)} accent />
      </View>
      <Text style={{ color: palette.text, fontSize: 18, fontWeight: "800" }}>What Pro adds</Text>
      <FeatureList />
      <Text style={{ color: palette.text, fontSize: 18, fontWeight: "800" }}>Price</Text>
      {PLANS.map((item) => (
        <View
          key={item.id}
          style={{
            minHeight: 52,
            borderRadius: 14,
            borderWidth: 1,
            borderColor: palette.line,
            backgroundColor: palette.card,
            paddingHorizontal: 14,
            paddingVertical: 8,
            justifyContent: "center",
          }}
        >
          <Text style={{ color: palette.text, fontSize: 17, fontWeight: "700" }}>{item.price}</Text>
          {item.id === "lifetime" ? <Text style={{ color: palette.muted, fontSize: 14 }}>One payment, instead of a plan</Text> : null}
        </View>
      ))}
      <Text style={{ color: palette.text, fontSize: 16, lineHeight: 22 }}>{PRO_OPEN_NOTE}</Text>
      <Text style={{ color: palette.faint, fontSize: 13 }}>No account and no ads. The pay stub scanner stays free.</Text>
    </Screen>
  );
}

/** The screen once checkout exists. Purchases need real code before PRO_OPEN is turned off. */
function PlanPicker() {
  const { palette } = useTheme();
  const [plan, setPlan] = useState<ProPlan>("year");
  const [note, setNote] = useState("");
  const today = todayCivil();
  return (
    <Screen withHeader>
      <Text style={{ color: palette.text, fontSize: 28, fontWeight: "800" }}>Pro</Text>
      <Text style={{ color: palette.muted, fontSize: 16, lineHeight: 22 }}>
        Free keeps the ledger. Pro adds the planning tools for weeks that change size.
      </Text>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Column title="Free" lines={FREE_FEATURES} />
        <Column title="Pro" lines={PRO_FEATURES.map((item) => item.name)} accent />
      </View>
      <Text style={{ color: palette.text, fontSize: 18, fontWeight: "800" }}>What Pro adds</Text>
      <FeatureList />
      <Text style={{ color: palette.text, fontSize: 18, fontWeight: "800" }}>Price</Text>
      {PLANS.map((item) => {
        const selected = plan === item.id;
        return (
          <Pressable
            key={item.id}
            accessibilityRole="button"
            accessibilityLabel={item.price}
            accessibilityState={{ selected }}
            onPress={() => {
              setPlan(item.id);
              setNote("");
            }}
            style={{
              minHeight: 52,
              borderRadius: 14,
              borderWidth: selected ? 2 : 1,
              borderColor: selected ? palette.accent : palette.line,
              backgroundColor: palette.card,
              paddingHorizontal: 14,
              justifyContent: "center",
            }}
          >
            <Text style={{ color: palette.text, fontSize: 17, fontWeight: "700" }}>{item.price}</Text>
          </Pressable>
        );
      })}
      <Button label={planButtonLabel(plan)} onPress={() => setNote(PURCHASES_OFF)} />
      {planHasTrial(plan) ? (
        <View style={{ gap: 6 }}>
          <Text style={{ color: palette.text, fontSize: 16, lineHeight: 22 }}>{trialOffer(plan, today)}</Text>
          <Text style={{ color: palette.muted, fontSize: 14, lineHeight: 20 }}>{TRIAL_CANCEL_NOTE}</Text>
        </View>
      ) : (
        <Text style={{ color: palette.text, fontSize: 16, lineHeight: 22 }}>{lifetimePurchaseNote()}</Text>
      )}
      {note ? <Text style={{ color: palette.text, fontSize: 16, lineHeight: 22 }}>{note}</Text> : null}
      <Text style={{ color: palette.faint, fontSize: 13 }}>No account and no ads. The pay stub scanner stays free.</Text>
    </Screen>
  );
}

function FeatureList() {
  const { palette } = useTheme();
  return (
    <>
      {PRO_FEATURES.map((item) => (
        <View key={item.name} style={{ gap: 2 }}>
          <Text style={{ color: palette.text, fontWeight: "700" }}>{item.name}</Text>
          <Text style={{ color: palette.muted, fontSize: 15, lineHeight: 21 }}>{item.detail}</Text>
        </View>
      ))}
    </>
  );
}

function Column({ title, lines, accent = false }: { title: string; lines: string[]; accent?: boolean }) {
  const { palette } = useTheme();
  return (
    <View style={{ flex: 1, gap: 6, backgroundColor: palette.card, borderRadius: 14, borderWidth: 1, borderColor: accent ? palette.accent : palette.line, padding: 12 }}>
      <Text style={{ color: accent ? palette.accent : palette.text, fontWeight: "800", fontSize: 16 }}>{title}</Text>
      {lines.map((line) => (
        <Text key={line} style={{ color: palette.text, fontSize: 13, lineHeight: 18 }}>
          {line}
        </Text>
      ))}
    </View>
  );
}
