import { Redirect } from "expo-router";
import { ActivityIndicator, View } from "react-native";
import { Text } from "../src/ui/text";
import { useApp } from "../src/state/AppState";
import { firstLaunch } from "../src/welcome/tour";

export default function Index() {
  const { ready, activeProfile, welcomeSeen, guestBrowsing } = useApp();
  if (!ready)
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 16, padding: 24 }}>
        <ActivityIndicator size="large" accessibilityLabel="Loading" />
        <Text style={{ fontSize: 18 }}>Opening your shifts…</Text>
      </View>
    );
  const place = firstLaunch(welcomeSeen, Boolean(activeProfile), guestBrowsing);
  return <Redirect href={place} />;
}
