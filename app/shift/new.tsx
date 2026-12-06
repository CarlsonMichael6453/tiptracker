import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ShiftForm } from "../../src/features/shift/ShiftForm";
import type { Role, ShiftRecord } from "../../src/domain/types";
import { requestReviewMoment } from "../../src/feedback/reviewBus";
import { shouldAskAfterShiftCount } from "../../src/feedback/message";
import { countShifts, listRoles, listShifts, saveNewShift } from "../../src/repo/repository";
import { useApp } from "../../src/state/AppState";
import { Muted, Screen } from "../../src/ui/components";

export default function NewShift() {
  const { db, activeProfile, reload } = useApp();
  const [roles, setRoles] = useState<Role[] | null>(null);
  const [lastHoursMode, setLastHoursMode] = useState<ShiftRecord["hoursMode"] | undefined>(undefined);

  useFocusEffect(
    useCallback(() => {
      if (!db || !activeProfile) return;
      void Promise.all([listRoles(db, activeProfile.id), listShifts(db, activeProfile.id)]).then(([nextRoles, shifts]) => {
        // The most recently logged shift, not the latest date, says how hours were last entered.
        const newest = shifts.reduce<ShiftRecord | null>((best, shift) => (!best || shift.createdAt > best.createdAt ? shift : best), null);
        setLastHoursMode(newest?.hoursMode);
        setRoles(nextRoles);
      });
    }, [db, activeProfile]),
  );

  if (!activeProfile || !db) return null;
  if (!roles) {
    return (
      <Screen withHeader>
        <Muted>Loading roles…</Muted>
      </Screen>
    );
  }

  return (
    <ShiftForm
      profile={activeProfile}
      roles={roles}
      lastHoursMode={lastHoursMode}
      submitLabel="Save"
      onSubmit={async (write) => {
        const id = await saveNewShift(db, write);
        const count = await countShifts(db, activeProfile.id);
        await reload();
        router.replace(`/shift/${id}`);
        if (shouldAskAfterShiftCount(count)) requestReviewMoment("shift");
      }}
    />
  );
}
