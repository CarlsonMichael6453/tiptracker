import { createMemoryWebDatabase } from "../src/db/webStore";
import { readWelcomeSeen, markWelcomeSeen, readGuestBrowsing, markGuestBrowsing, clearGuestBrowsing } from "../src/repo/welcomeState";
import { deleteAllData } from "../src/repo/webRepository";
import {
  APPEARANCE_STEP_COPY,
  APPEARANCE_TOUR_MS,
  APPEARANCE_TOUR_PAIRS,
  appearanceTourIndex,
  appearanceTourScrollAnimated,
  clampTourRect,
  REPLAY_TOUR_LABEL,
  APPEARANCE_TOUR_FOCUS_Y,
  scrollYToWindowTarget,
} from "../src/welcome/appearanceTour";
import { TOUR_STEPS, appEntry, firstLaunch, shouldShowWelcome, stepAfter, tourControls } from "../src/welcome/tour";

describe("welcome and tour", () => {
  test("the welcome page shows until it is marked seen, and it survives a reload", async () => {
    const db = createMemoryWebDatabase();
    expect(await readWelcomeSeen(db)).toBe(false);
    expect(shouldShowWelcome(false)).toBe(true);
    await markWelcomeSeen(db);
    expect(await readWelcomeSeen(db)).toBe(true);
    expect(shouldShowWelcome(true)).toBe(false);
    const stored = await db.read((state) => state);
    const reloaded = createMemoryWebDatabase(structuredClone(stored));
    expect(await readWelcomeSeen(reloaded)).toBe(true);
  });

  test("deleting everything shows the welcome page again", async () => {
    const db = createMemoryWebDatabase();
    await markWelcomeSeen(db);
    await deleteAllData(db);
    expect(await readWelcomeSeen(db)).toBe(false);
    expect(shouldShowWelcome(false)).toBe(true);
  });

  test("next advances, and the last step offers Get started and Replay tour", () => {
    expect(TOUR_STEPS.map((step) => step.id)).toEqual(["shift", "mark", "camera", "stub-demo", "pace", "history", "summary", "budget", "appearance"]);
    expect(TOUR_STEPS.filter((step) => step.id === "history" || step.id === "summary").map((step) => step.title)).toEqual(["History", "Summary"]);
    expect(stepAfter(0, TOUR_STEPS.length, "skip")).toEqual({ index: 0, finished: true });
    expect(stepAfter(3, TOUR_STEPS.length, "skip")).toEqual({ index: 3, finished: true });
    const appearance = TOUR_STEPS[TOUR_STEPS.length - 1];
    expect(appearance?.title).toBe(APPEARANCE_STEP_COPY.title);
    expect(appearance?.body).toBe(APPEARANCE_STEP_COPY.body);
    expect(appearance?.body).toBe("This is Settings, where you can change the layout, colors, fonts, and more.");
    expect(appearance?.href).toBe("/(tabs)/settings");
    expect(appearance?.target).toBe("appearance");
    expect(appearance?.body).not.toContain("goal");
    expect(REPLAY_TOUR_LABEL).toBe("Replay tour");
    expect(tourControls(0, TOUR_STEPS.length)).toEqual({ next: true, getStarted: false, replay: false, skip: true });
    expect(tourControls(4, TOUR_STEPS.length)).toEqual({ next: true, getStarted: false, replay: false, skip: true });
    expect(tourControls(TOUR_STEPS.length - 1, TOUR_STEPS.length)).toEqual({ next: false, getStarted: true, replay: true, skip: false });
    expect(stepAfter(0, TOUR_STEPS.length, "next")).toEqual({ index: 1, finished: false });
    expect(stepAfter(2, TOUR_STEPS.length, "next").index).toBe(TOUR_STEPS.findIndex((step) => step.id === "stub-demo"));
    expect(stepAfter(TOUR_STEPS.length - 1, TOUR_STEPS.length, "next")).toEqual({ index: TOUR_STEPS.length - 1, finished: false });
    const last = TOUR_STEPS.length - 1;
    expect(stepAfter(last, TOUR_STEPS.length, "get-started")).toEqual({ index: last, finished: true });
    expect(stepAfter(last, TOUR_STEPS.length, "replay")).toEqual({ index: 0, finished: false });
    expect(stepAfter(2, TOUR_STEPS.length, "replay")).toEqual({ index: 0, finished: false });
    expect(appEntry(false)).toBe("/onboarding");
    expect(appEntry(true)).toBe("/(tabs)");
  });

  test("Look around first is kept across a refresh, and cleared when it should be", async () => {
    const db = createMemoryWebDatabase();
    expect(await readGuestBrowsing(db)).toBe(false);
    await markGuestBrowsing(db);
    expect(await readGuestBrowsing(db)).toBe(true);
    const stored = await db.read((state) => state);
    const reloaded = createMemoryWebDatabase(structuredClone(stored));
    expect(await readGuestBrowsing(reloaded)).toBe(true);
    await clearGuestBrowsing(reloaded);
    expect(await readGuestBrowsing(reloaded)).toBe(false);

    await markGuestBrowsing(db);
    await markWelcomeSeen(db);
    await deleteAllData(db);
    expect(await readGuestBrowsing(db)).toBe(false);
  });

  test("a refresh while looking around opens the tabs, not Quick intro", () => {
    expect(firstLaunch(true, false, true)).toBe("/(tabs)");
    expect(firstLaunch(true, false, false)).toBe("/onboarding");
    expect(firstLaunch(true, false)).toBe("/onboarding");
    // Welcome always comes first, and a profile always wins.
    expect(firstLaunch(false, false, true)).toBe("/welcome");
    expect(firstLaunch(true, true, true)).toBe("/(tabs)");
  });

  test("the last tour step has no Skip, and every earlier step does", () => {
    for (let index = 0; index < TOUR_STEPS.length - 1; index += 1) {
      expect(tourControls(index, TOUR_STEPS.length).skip).toBe(true);
    }
    expect(tourControls(TOUR_STEPS.length - 1, TOUR_STEPS.length).skip).toBe(false);
  });

  test("first launch is welcome, then the tour or skip, then profile setup", () => {
    expect(firstLaunch(false, false)).toBe("/welcome");
    expect(firstLaunch(false, true)).toBe("/welcome");
    expect(firstLaunch(true, false)).toBe("/onboarding");
    expect(firstLaunch(true, true)).toBe("/(tabs)");
    expect(appEntry(false)).toBe("/onboarding");
    expect(appEntry(true)).toBe("/(tabs)");
  });

  test("the appearance preview cycles four looks once, then stops", () => {
    expect(APPEARANCE_TOUR_MS).toBe(1100);
    expect(APPEARANCE_TOUR_PAIRS.map((pair) => [pair.colorTheme, pair.font])).toEqual([
      ["sunset", "fredoka"],
      ["mint", "nunito"],
      ["neon", "comic-neue"],
      ["bubblegum", "source-serif"],
    ]);
    expect(appearanceTourIndex(0, false)).toBe(0);
    expect(appearanceTourIndex(APPEARANCE_TOUR_MS - 1, false)).toBe(0);
    expect(appearanceTourIndex(APPEARANCE_TOUR_MS, false)).toBe(1);
    expect(appearanceTourIndex(APPEARANCE_TOUR_MS * 2, false)).toBe(2);
    expect(appearanceTourIndex(APPEARANCE_TOUR_MS * 3, false)).toBe(3);
    expect(appearanceTourIndex(APPEARANCE_TOUR_MS * 4, false)).toBe(null);
    expect(appearanceTourIndex(0, true)).toBe(null);
  });

  test("the last tour step scrolls to fonts and colors, and jumps when motion is reduced", () => {
    expect(appearanceTourScrollAnimated(false)).toBe(true);
    expect(appearanceTourScrollAnimated(true)).toBe(false);
    expect(APPEARANCE_TOUR_FOCUS_Y).toBe(312);
    expect(scrollYToWindowTarget(0, 800, APPEARANCE_TOUR_FOCUS_Y)).toBe(488);
    expect(scrollYToWindowTarget(400, APPEARANCE_TOUR_FOCUS_Y, APPEARANCE_TOUR_FOCUS_Y)).toBe(400);
    expect(scrollYToWindowTarget(40, 10, APPEARANCE_TOUR_FOCUS_Y)).toBe(0);
    const hole = clampTourRect({ x: 16, y: -80, width: 300, height: 900 }, 390, 700);
    expect(hole).toEqual({ x: 8, y: 0, w: 316, h: 700 });
    expect(clampTourRect({ x: 20, y: 800, width: 100, height: 40 }, 390, 700)).toBeNull();
  });
});
