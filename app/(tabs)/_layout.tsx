import { Redirect, Tabs } from "expo-router";
import { Pressable } from "react-native";
import { Text } from "../../src/ui/text";
import { useApp } from "../../src/state/AppState";
import { useTheme } from "../../src/ui/theme";
import { TourAnchor, useTour } from "../../src/ui/TourLayer";
import { firstLaunch } from "../../src/welcome/tour";

export default function TabsLayout() {
  const { palette, fontFamily, boldFontFamily } = useTheme();
  const { ready, activeProfile, welcomeSeen, guestBrowsing } = useApp();
  const { running } = useTour();
  // A fresh visitor who deep-links or navigates straight to a tab has no
  // profile yet, and every tab renders nothing without one. Send them to
  // the start of the flow instead of a blank screen. The tour is exempt:
  // it walks the real tabs with an unsaved stand-in profile. So is a
  // visitor who chose "Look around first" on onboarding: the tabs show
  // their empty states for them.
  if (ready && !activeProfile && !running && !guestBrowsing) {
    return <Redirect href={firstLaunch(welcomeSeen, false)} />;
  }
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: "transparent" },
        tabBarStyle: { backgroundColor: palette.card, borderTopColor: palette.line, minHeight: 56 },
        tabBarActiveTintColor: palette.accent,
        tabBarInactiveTintColor: palette.faint,
        tabBarLabelStyle: { fontSize: 13, fontWeight: "700", fontFamily: boldFontFamily ?? fontFamily },
        tabBarLabel: ({ color, children }) => (
          <Text style={{ color, fontSize: 13, fontWeight: "700" }}>{children}</Text>
        ),
        tabBarIcon: () => null,
        tabBarIconStyle: { display: "none", width: 0, height: 0 },
      }}
    >
      <Tabs.Screen name="index" options={{ title: "Home" }} />
      <Tabs.Screen
        name="history"
        options={{
          title: "History",
          tabBarButton: ({ ref: _ref, ...props }) => (
            <TourAnchor id="history-tab" style={{ flex: 1 }}>
              <Pressable {...props} />
            </TourAnchor>
          ),
        }}
      />
      <Tabs.Screen
        name="summary"
        options={{
          title: "Summary",
          tabBarButton: ({ ref: _ref, ...props }) => (
            <TourAnchor id="summary-tab" style={{ flex: 1 }}>
              <Pressable {...props} />
            </TourAnchor>
          ),
        }}
      />
      <Tabs.Screen
        name="budget"
        options={{
          title: "Budget",
          tabBarButton: ({ ref: _ref, ...props }) => (
            <TourAnchor id="budget-tab" style={{ flex: 1 }}>
              <Pressable {...props} />
            </TourAnchor>
          ),
        }}
      />
      <Tabs.Screen name="settings" options={{ title: "Settings" }} />
    </Tabs>
  );
}
