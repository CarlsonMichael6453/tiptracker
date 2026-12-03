import { Redirect, router } from "expo-router";
import { ProfileSetup } from "../src/features/profile/ProfileSetup";
import { createProfile } from "../src/repo/repository";
import { useApp } from "../src/state/AppState";

export default function Onboarding() {
  const { db, activeProfile, reload, startGuestBrowsing } = useApp();
  if (activeProfile) return <Redirect href="/(tabs)" />;
  return (
    <ProfileSetup
      submitLabel="That's me"
      onSkip={async () => {
        // Wait for the flag to be set and stored before leaving, so the tab guard never sees "no profile, not browsing".
        await startGuestBrowsing();
        router.replace("/(tabs)");
      }}
      onSubmit={async (value) => {
        if (!db) return;
        await createProfile(db, value);
        await reload();
        router.replace("/(tabs)");
      }}
    />
  );
}
