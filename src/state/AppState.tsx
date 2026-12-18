import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { openDatabase } from "../db/database";
import type { AppDatabase } from "../db/types";
import type { Appearance, AppearanceSettings, Profile } from "../domain/types";
import {
  getActiveProfileId,
  getAppearance,
  getProfile,
  listProfiles,
  setActiveProfileId,
  setAppearance as saveAppearance,
  updateProfile,
} from "../repo/repository";
import {
  clearGuestBrowsing,
  markGuestBrowsing,
  markWelcomeSeen as persistWelcomeSeen,
  readGuestBrowsing,
  readWelcomeSeen,
} from "../repo/welcomeState";

type AppContextValue = {
  ready: boolean;
  bootError: string | null;
  retryBoot: () => void;
  db: AppDatabase | null;
  profiles: Profile[];
  activeProfile: Profile | null;
  appearance: Appearance;
  reload: () => Promise<void>;
  setActive: (id: string) => Promise<void>;
  updateAppearance: (value: Appearance) => Promise<void>;
  saveProfileAppearance: (value: AppearanceSettings) => Promise<void>;
  saveTipJar: (patch: Partial<Pick<Profile, "weeklyGoalCents" | "showTipJar" | "tipJarCelebratedWeek" | "goalIndicator">>) => Promise<void>;
  welcomeSeen: boolean;
  markWelcomeSeen: () => Promise<void>;
  /** True after "Look around first" on Quick intro: tabs show their empty states instead of bouncing back to setup. Stored on the device, so a refresh keeps it. Cleared once a profile exists or everything is deleted. */
  guestBrowsing: boolean;
  /** Resolves after the flag is both in memory and stored, so the caller can navigate without racing the tab guard. */
  startGuestBrowsing: () => Promise<void>;
};

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [bootError, setBootError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const retryBoot = useCallback(() => {
    setReady(false);
    setBootError(null);
    setAttempt((value) => value + 1);
  }, []);
  const [db, setDb] = useState<AppDatabase | null>(null);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [activeProfile, setActiveProfile] = useState<Profile | null>(null);
  const [appearance, setAppearanceState] = useState<Appearance>("system");
  const [welcomeSeen, setWelcomeSeen] = useState(false);
  const [guestBrowsing, setGuestBrowsing] = useState(false);

  const reload = useCallback(async () => {
    const database = db ?? (await openDatabase());
    if (!db) setDb(database);
    const [list, activeId, appearanceValue, seen, guest] = await Promise.all([
      listProfiles(database),
      getActiveProfileId(database),
      getAppearance(database),
      readWelcomeSeen(database),
      readGuestBrowsing(database),
    ]);
    let active = activeId ? await getProfile(database, activeId) : null;
    if (!active && list[0]) {
      active = list[0];
      await setActiveProfileId(database, list[0].id);
    }
    setProfiles(list);
    setActiveProfile(active);
    setAppearanceState(appearanceValue);
    setWelcomeSeen(seen);
    setGuestBrowsing(guest);
  }, [db]);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      if (!cancelled) setBootError("Opening your shifts is taking longer than expected.");
    }, 12000);
    (async () => {
      try {
        const database = await openDatabase();
        if (cancelled) return;
        const [list, activeId, appearanceValue, seen, guest] = await Promise.all([
          listProfiles(database),
          getActiveProfileId(database),
          getAppearance(database),
          readWelcomeSeen(database),
          readGuestBrowsing(database),
        ]);
        let active = activeId ? list.find((profile) => profile.id === activeId) ?? null : null;
        if (!active && list[0]) {
          if (cancelled) return;
          active = list[0];
          await setActiveProfileId(database, list[0].id);
        }
        if (cancelled) return;
        setDb(database);
        setBootError(null);
        setProfiles(list);
        setActiveProfile(active);
        setAppearanceState(appearanceValue);
        setWelcomeSeen(seen);
        // Same batch as ready, so the first render after a refresh already knows the visitor was looking around.
        setGuestBrowsing(guest);
        setReady(true);
      } catch (error) {
        if (cancelled) return;
        setBootError(error instanceof Error ? error.message : "Could not open Apron Pocket.");
        setReady(true);
      } finally {
        clearTimeout(timer);
      }
    })();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [attempt]);

  const setActive = useCallback(
    async (id: string) => {
      if (!db) return;
      await setActiveProfileId(db, id);
      await reload();
    },
    [db, reload],
  );

  const updateAppearance = useCallback(
    async (value: Appearance) => {
      if (!db) return;
      await saveAppearance(db, value);
      setAppearanceState(value);
    },
    [db],
  );

  const saveTipJar = useCallback(
    async (patch: Partial<Pick<Profile, "weeklyGoalCents" | "showTipJar" | "tipJarCelebratedWeek" | "goalIndicator">>) => {
      if (!db || !activeProfile) return;
      const next = { ...activeProfile, ...patch };
      setActiveProfile(next);
      setProfiles((list) => list.map((profile) => (profile.id === next.id ? next : profile)));
      await updateProfile(db, next.id, patch);
    },
    [db, activeProfile],
  );

  const saveProfileAppearance = useCallback(
    async (value: AppearanceSettings) => {
      if (!db || !activeProfile) return;
      const next = { ...activeProfile, appearance: value };
      setActiveProfile(next);
      setProfiles((list) => list.map((profile) => (profile.id === next.id ? next : profile)));
      await updateProfile(db, next.id, { appearance: value });
    },
    [db, activeProfile],
  );

  const startGuestBrowsing = useCallback(async () => {
    setGuestBrowsing(true);
    if (db) await markGuestBrowsing(db);
  }, [db]);

  // Once there is a profile the flag has done its job. Drop it so deleting the profile later starts clean.
  useEffect(() => {
    if (!db || !activeProfile || !guestBrowsing) return;
    setGuestBrowsing(false);
    void clearGuestBrowsing(db);
  }, [db, activeProfile, guestBrowsing]);

  const markWelcomeSeen = useCallback(async () => {
    if (!db) return;
    setWelcomeSeen(true);
    await persistWelcomeSeen(db);
  }, [db]);

  const value = useMemo(
    () => ({
      ready,
      bootError,
      retryBoot,
      db,
      profiles,
      activeProfile,
      appearance,
      reload,
      setActive,
      updateAppearance,
      saveProfileAppearance,
      saveTipJar,
      welcomeSeen,
      markWelcomeSeen,
      guestBrowsing,
      startGuestBrowsing,
    }),
    [ready, bootError, retryBoot, db, profiles, activeProfile, appearance, reload, setActive, updateAppearance, saveProfileAppearance, saveTipJar, welcomeSeen, markWelcomeSeen, guestBrowsing, startGuestBrowsing],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const value = useContext(AppContext);
  if (!value) throw new Error("useApp must be used inside AppProvider");
  return value;
}
