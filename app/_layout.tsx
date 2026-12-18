import "react-native-gesture-handler";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { ActivityIndicator, View } from "react-native";
import { Button } from "../src/ui/components";
import { Text } from "../src/ui/text";
import { AppProvider, useApp } from "../src/state/AppState";
import { MoveRedirect } from "../src/ui/DataSafety";
import { DialogHost } from "../src/ui/dialogs";
import { ReviewPrompt } from "../src/ui/ReviewPrompt";
import { ThemeProvider, useTheme } from "../src/ui/theme";
import { TourDemoProvider } from "../src/ui/TourDemo";
import { TourProvider } from "../src/ui/TourLayer";

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <AppProvider>
        <Gate />
      </AppProvider>
    </GestureHandlerRootView>
  );
}

function Gate() {
  const { ready, bootError } = useApp();
  return (
    <ThemeProvider>
      <TourProvider>
        <TourDemoProvider>{bootError ? <BootError message={bootError} /> : ready ? <Navigation /> : <BootLoading />}</TourDemoProvider>
      </TourProvider>
      {/* Web only: React Native's Alert is silent in a browser, so questions are drawn here. */}
      <DialogHost />
      {/* Web only: a tab left on the old address after the site moved goes to the new one. */}
      <MoveRedirect />
    </ThemeProvider>
  );
}

function Navigation() {
  const { palette, scheme, fontFamily, boldFontFamily } = useTheme();
  const titleFont = boldFontFamily ?? fontFamily;
  return (
    <>
      <StatusBar style={scheme === "dark" ? "light" : "dark"} />
      <ReviewPrompt />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: palette.card },
          headerTintColor: palette.text,
          headerTitleStyle: { fontWeight: "700", fontFamily: titleFont },
          headerTitle: ({ children, tintColor }) => (
            <Text style={{ color: tintColor ?? palette.text, fontSize: 17, fontWeight: "700" }}>{children}</Text>
          ),
          headerShadowVisible: false,
          contentStyle: { backgroundColor: "transparent" },
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="onboarding" options={{ headerShown: false }} />
        <Stack.Screen name="welcome" options={{ headerShown: false }} />
        <Stack.Screen name="tour" options={{ headerShown: false }} />
        <Stack.Screen name="shift/new" options={{ title: "Log shift" }} />
        <Stack.Screen name="shift/[id]" options={{ title: "Shift" }} />
        <Stack.Screen name="shift/edit/[id]" options={{ title: "Edit shift" }} />
        <Stack.Screen name="profile/new" options={{ title: "Add profile" }} />
        <Stack.Screen name="role/new" options={{ title: "Add role" }} />
        <Stack.Screen name="role/[id]" options={{ title: "Role" }} />
        <Stack.Screen name="data/delete" options={{ title: "Delete everything" }} />
        <Stack.Screen name="goal/new" options={{ title: "New goal" }} />
        <Stack.Screen name="goal/[id]" options={{ title: "Goal" }} />
        <Stack.Screen name="stub/scan" options={{ title: "Add pay stub" }} />
        <Stack.Screen name="stub/review" options={{ title: "Review stub" }} />
        <Stack.Screen name="stub/index" options={{ title: "Pay stubs" }} />
        <Stack.Screen name="stub/[id]" options={{ title: "Pay stub" }} />
        <Stack.Screen name="feedback" options={{ title: "Send feedback" }} />
        <Stack.Screen name="report/year" options={{ title: "Year-end report" }} />
        <Stack.Screen name="pro" options={{ title: "Pro" }} />
      </Stack>
    </>
  );
}

/** Shown while the on-device store opens, so first paint is never a blank page. */
function BootLoading() {
  const { palette } = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: palette.bg, alignItems: "center", justifyContent: "center", padding: 24, gap: 16 }}>
      <ActivityIndicator size="large" color={palette.accent} accessibilityLabel="Loading" />
      <Text style={{ color: palette.text, fontSize: 18, textAlign: "center" }}>Opening your shifts…</Text>
    </View>
  );
}

function BootError({ message }: { message: string }) {
  const { retryBoot } = useApp();
  const { palette } = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: palette.bg, alignItems: "center", justifyContent: "center", padding: 24 }}>
      <Text style={{ color: palette.text, fontSize: 18, textAlign: "center" }}>{message}</Text>
      <Text style={{ color: palette.muted, textAlign: "center", marginVertical: 16 }}>
        Close other copies of Apron Pocket and check that storage is allowed. Retry keeps your saved records.
      </Text>
      <Button label="Try again" onPress={retryBoot} />
    </View>
  );
}
