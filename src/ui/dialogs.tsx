import { useEffect, useSyncExternalStore } from "react";
import { Alert, Platform, Pressable, View } from "react-native";
import { answerDialog, currentDialog, openDialog, subscribeDialogs, type DialogRequest } from "./dialogStore";
import { Text } from "./text";
import { useTheme } from "./theme";

export type AskOptions = {
  title: string;
  message?: string;
  /** The safe choice, such as "Cancel" or "Go back". */
  cancel: string;
  /** The action, such as "Delete" or "Save it". */
  confirm: string;
  destructive?: boolean;
};

/**
 * Asks a yes/no question. Resolves true only when the action button is chosen.
 * Phones show the system alert. The web build uses DialogHost, because
 * Alert.alert is a no-op in a browser.
 */
export function ask(options: AskOptions): Promise<boolean> {
  if (Platform.OS === "web") {
    return openDialog({
      title: options.title,
      message: options.message ?? null,
      cancel: options.cancel,
      confirm: options.confirm,
      destructive: options.destructive === true,
    });
  }
  return new Promise((resolve) => {
    Alert.alert(options.title, options.message, [
      { text: options.cancel, style: "cancel", onPress: () => resolve(false) },
      { text: options.confirm, style: options.destructive ? "destructive" : "default", onPress: () => resolve(true) },
    ]);
  });
}

/** Shows a notice with one OK button. */
export function tell(title: string, message?: string): Promise<void> {
  if (Platform.OS === "web") {
    return openDialog({ title, message: message ?? null, cancel: null, confirm: "OK", destructive: false }).then(() => undefined);
  }
  return new Promise((resolve) => {
    Alert.alert(title, message, [{ text: "OK", onPress: () => resolve() }]);
  });
}

/** Draws the open question over every screen on the web build. Renders nothing on phones. */
export function DialogHost() {
  const dialog = useSyncExternalStore(subscribeDialogs, currentDialog, currentDialog);
  if (Platform.OS !== "web" || !dialog) return null;
  return <DialogCard dialog={dialog} />;
}

function DialogCard({ dialog }: { dialog: DialogRequest }) {
  const { palette } = useTheme();

  useEffect(() => {
    if (typeof document === "undefined" || dialog.cancel == null) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") answerDialog(dialog.id, false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [dialog]);

  return (
    <View
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 100,
        backgroundColor: "rgba(16, 18, 14, 0.62)",
        alignItems: "center",
        justifyContent: "center",
        padding: 20,
      }}
    >
      <View
        role="alertdialog"
        aria-modal
        aria-label={dialog.title}
        style={{
          width: "100%",
          maxWidth: 380,
          backgroundColor: palette.card,
          borderRadius: 16,
          padding: 18,
          gap: 12,
          borderWidth: 1,
          borderColor: palette.line,
        }}
      >
        <Text style={{ color: palette.text, fontSize: 18, lineHeight: 24, fontWeight: "800" }}>{dialog.title}</Text>
        {dialog.message ? <Text style={{ color: palette.text, fontSize: 16, lineHeight: 22 }}>{dialog.message}</Text> : null}
        <View style={{ flexDirection: "row", gap: 10, marginTop: 4 }}>
          {dialog.cancel != null ? (
            <DialogButton label={dialog.cancel} kind="cancel" onPress={() => answerDialog(dialog.id, false)} />
          ) : null}
          <DialogButton
            label={dialog.confirm}
            kind={dialog.destructive ? "destructive" : "confirm"}
            onPress={() => answerDialog(dialog.id, true)}
          />
        </View>
      </View>
    </View>
  );
}

function DialogButton({ label, kind, onPress }: { label: string; kind: "cancel" | "confirm" | "destructive"; onPress: () => void }) {
  const { palette } = useTheme();
  const background = kind === "confirm" ? palette.primary : kind === "destructive" ? palette.card : palette.cardAlt;
  const color = kind === "confirm" ? palette.onPrimary : kind === "destructive" ? palette.danger : palette.text;
  const border = kind === "destructive" ? palette.danger : kind === "cancel" ? palette.line : "transparent";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        flex: 1,
        minHeight: 48,
        paddingHorizontal: 10,
        borderRadius: 14,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: background,
        borderWidth: 1,
        borderColor: border,
        opacity: pressed ? 0.85 : 1,
      })}
    >
      <Text style={{ color, fontWeight: "800", fontSize: 17, textAlign: "center" }}>{label}</Text>
    </Pressable>
  );
}
