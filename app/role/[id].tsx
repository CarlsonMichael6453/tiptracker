import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { RoleEditor } from "../../src/features/role/RoleEditor";
import type { Role } from "../../src/domain/types";
import { deleteRole, getRole, listRoles, updateRole } from "../../src/repo/repository";
import { useApp } from "../../src/state/AppState";
import { Muted, Screen } from "../../src/ui/components";
import { ask, tell } from "../../src/ui/dialogs";

export default function EditRole() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { db, activeProfile, reload } = useApp();
  const [role, setRole] = useState<Role | null | undefined>(undefined);
  const [onlyRole, setOnlyRole] = useState(false);

  useEffect(() => {
    if (!db || !id || !activeProfile) return;
    void Promise.all([getRole(db, id), listRoles(db, activeProfile.id)]).then(([next, roles]) => {
      setRole(next);
      setOnlyRole(roles.length <= 1);
    });
  }, [db, id, activeProfile]);

  if (!db || !activeProfile || role === undefined) return null;
  if (!role) {
    return (
      <Screen withHeader>
        <Muted>That role isn’t on this profile.</Muted>
      </Screen>
    );
  }

  return (
    <RoleEditor
      role={role}
      profileWageCents={activeProfile.defaultWageCents}
      onSave={async (value) => {
        try {
          await updateRole(db, role.id, value);
          await reload();
          router.back();
        } catch (error) {
          const message = error instanceof Error ? error.message : "Could not save the role.";
          if (message.toLowerCase().includes("unique")) {
            void tell("That role name is already on this profile.");
            return;
          }
          void tell(message);
        }
      }}
      onDelete={
        onlyRole
          ? () => void tell("You need at least one role.")
          : () => {
              void ask({
                title: `Delete the ${role.name} role?`,
                message: `Shifts already logged keep the name ${role.name}.`,
                cancel: "Cancel",
                confirm: "Delete",
                destructive: true,
              }).then(async (yes) => {
                if (!yes) return;
                try {
                  await deleteRole(db, role.id);
                  await reload();
                  if (router.canGoBack()) router.back();
                  else router.replace("/(tabs)/settings");
                } catch (error: unknown) {
                  void tell(error instanceof Error ? error.message : "Could not delete the role.");
                }
              });
            }
      }
    />
  );
}
