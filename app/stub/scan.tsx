import { router, useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { Platform, Pressable } from "react-native";
import { useApp } from "../../src/state/AppState";
import { extractImageText, extractPdfText, pickStub } from "../../src/scan/extract";
import { isStubPhoto } from "../../src/scan/photo";
import { setPendingScan } from "../../src/scan/pending";
import { Screen } from "../../src/ui/components";
import { useTheme } from "../../src/ui/theme";
import { Text } from "../../src/ui/text";

export default function ScanStub() {
  const { palette } = useTheme();
  const { activeProfile } = useApp();
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  const active = useRef<AbortController | null>(null);

  const cancel = useCallback(() => {
    active.current?.abort();
    active.current = null;
    setStatus("");
  }, []);
  useFocusEffect(useCallback(() => () => cancel(), [cancel]));

  const review = (text: string, photoDataUrl: string | null, source: "photo" | "pdf" | "manual") => {
    if (source !== "manual" && !text.trim()) {
      setError("No text was found. Try a clearer photo or enter the numbers by hand.");
      return;
    }
    if (!activeProfile) return;
    setPendingScan({ text, photoDataUrl, source, profileId: activeProfile.id });
    router.push("/stub/review");
  };

  function choose(kind: "camera" | "photo" | "pdf") {
    if (active.current) return;
    setError("");
    pickStub(kind, (file) => void scan(file, kind === "pdf"));
  }

  async function scan(file: File, pdf: boolean) {
    if (active.current) return;
    const task = new AbortController();
    active.current = task;
    setStatus(pdf ? "Reading the PDF on this device…" : "Reading the photo on this device…");
    const timer = setTimeout(() => {
      if (active.current !== task) return;
      cancel();
      setError("Reading took too long. Try a clearer photo or enter the numbers by hand.");
    }, 90000);
    try {
      const text = pdf
        ? await extractPdfText(await file.arrayBuffer(), task.signal)
        : await extractImageText(file, task.signal);
      if (task.signal.aborted) return;
      if (pdf && !text.trim()) {
        setError("This PDF has no readable text. Choose a photo of the page or enter the numbers by hand.");
        return;
      }
      const photo = !pdf && text.trim() ? await blobToDataUrl(file) : null;
      if (!task.signal.aborted) review(text, isStubPhoto(photo) ? photo : null, pdf ? "pdf" : "photo");
    } catch {
      if (!task.signal.aborted) setError("Could not read that file. Check your connection for the first scan or enter the numbers by hand.");
    } finally {
      clearTimeout(timer);
      if (active.current === task) {
        active.current = null;
        setStatus("");
      }
    }
  }

  if (!activeProfile) return (
    <Screen withHeader>
      <Text style={{ color: palette.text }}>Choose a profile to keep your pay stubs together.</Text>
      <Action label="Set up a profile" onPress={() => router.push("/onboarding")} />
    </Screen>
  );

  return (
    <Screen withHeader>
      <Text style={{ color: palette.text, fontSize: 18, lineHeight: 26 }}>
        Compare your pay stub with logged shifts. Check the numbers before saving them to {activeProfile.name}.
      </Text>
      <Action label="Enter by hand" onPress={() => { cancel(); review("", null, "manual"); }} />
      {Platform.OS === "web" ? (
        <>
          <Text style={{ color: palette.muted }}>
            Files stay on this device. The first scan needs a connection to load the reader. Use a photo for scanned PDFs.
          </Text>
          {status ? (
            <Action label="Cancel scan" onPress={cancel} />
          ) : (
            <>
              <Action label="Take a photo" onPress={() => choose("camera")} />
              <Action label="Choose a photo" onPress={() => choose("photo")} />
              <Action label="Import a PDF" onPress={() => choose("pdf")} />
            </>
          )}
        </>
      ) : null}
      <Action label="Past pay stubs" onPress={() => { cancel(); router.push("/stub"); }} />
      {status ? <Text style={{ color: palette.muted }}>{status}</Text> : null}
      {error ? <Text style={{ color: palette.danger }}>{error}</Text> : null}
    </Screen>
  );
}

function Action({ label, onPress }: { label: string; onPress: () => void }) {
  const { palette } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={{ minHeight: 48, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: palette.card, borderWidth: 1, borderColor: palette.line }}>
      <Text style={{ color: palette.text, fontWeight: "700", fontSize: 17 }}>{label}</Text>
    </Pressable>
  );
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
