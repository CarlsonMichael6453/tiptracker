import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { repeatShiftDraft } from "../../src/features/shift/model";
import { ShiftForm } from "../../src/features/shift/ShiftForm";
import type { Role, ShiftRecord } from "../../src/domain/types";
import { requestReviewMoment } from "../../src/feedback/reviewBus";
import { shouldAskAfterShiftCount } from "../../src/feedback/message";
import { countShifts, listRoles, listShifts, saveNewShift } from "../../src/repo/repository";
import { useApp } from "../../src/state/AppState";
import { Muted, Screen } from "../../src/ui/components";

export default function NewShift() {
  const { db, activeProfile, reload } = useApp();
  const { repeat } = useLocalSearchParams<{ repeat?: string }>();
  const [previous, setPrevious] = useState<ShiftRecord | null>(null);
  const [roles, setRoles] = useState<Role[] | null>(null);
  const [lastHoursMode, setLastHoursMode] = useState<ShiftRecord["hoursMode"] | undefined>(undefined);

  useFocusEffect(
    useCallback(() => {
      if (!db || !activeProfile) return;
      let current = true;
      void Promise.all([listRoles(db, activeProfile.id), listShifts(db, activeProfile.id)]).then(([nextRoles, shifts]) => {
        if (!current) return;
        setPrevious(shifts.find((shift) => shift.id === repeat) ?? null);
        // The most recently logged shift, not the latest date, says how hours were last entered.
        const newest = shifts.reduce<ShiftRecord | null>((best, shift) => (!best || shift.createdAt > best.createdAt ? shift : best), null);
        setLastHoursMode(newest?.hoursMode);
        setRoles(nextRoles);
      });
      return () => { current = false; };
    }, [db, activeProfile, repeat]),
  );

  if (!activeProfile || !db) return null;
  if (!roles) {
    return (
      <Screen withHeader>
        <Muted>Loading roles…</Muted>
      </Screen>
    );
  }

  const initial = previous ? repeatShiftDraft(activeProfile, roles, previous) : null;
  return (
    <ShiftForm
      key={activeProfile.id}
      initial={initial ?? undefined}
      profile={activeProfile}
      roles={roles}
      lastHoursMode={lastHoursMode}
      submitLabel="Save"
      onSubmit={async (write) => {
        const id = await saveNewShift(db, write);
        const count = await countShifts(db, activeProfile.id);
        await reload();
        router.replace(`/shift/${id}?saved=1`);
        if (shouldAskAfterShiftCount(count)) requestReviewMoment("shift");
      }}
    />
  );
}
