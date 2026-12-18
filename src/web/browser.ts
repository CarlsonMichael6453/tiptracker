import { Platform } from "react-native";

/**
 * Browser storage helpers and file sharing for web and native builds.
 */

type BrowserNavigator = {
  standalone?: boolean;
  share?: (data: { files?: File[]; title?: string }) => Promise<void>;
  canShare?: (data: { files?: File[] }) => boolean;
  storage?: { persist?: () => Promise<boolean>; persisted?: () => Promise<boolean> };
};

function browserNavigator(): BrowserNavigator | null {
  if (Platform.OS !== "web" || typeof navigator === "undefined") return null;
  return navigator as unknown as BrowserNavigator;
}

/**
 * True in a Safari tab on an iPhone or iPad. Safari gives the Home Screen copy its own
 * storage, and can clear a site's storage when it hasn't been opened for a week, so
 * shifts belong in the Home Screen app. `navigator.standalone` only exists on iOS and iPadOS.
 */
export function inIosSafariTab(): boolean {
  const nav = browserNavigator();
  return nav != null && typeof nav.standalone === "boolean" && nav.standalone === false;
}

/**
 * True in an app opened from the Home Screen (or installed from the browser), false in a tab.
 * On iPhone and iPad that app has its own storage, apart from Safari's.
 */
export function runningFromHomeScreen(): boolean {
  const nav = browserNavigator();
  if (!nav) return false;
  if (nav.standalone === true) return true;
  if (typeof matchMedia !== "function") return false;
  return matchMedia("(display-mode: standalone)").matches || matchMedia("(display-mode: fullscreen)").matches;
}

/** Asks the browser not to clear this site's storage when space runs low. Fire and forget. */
export function requestPersistentStorage(): void {
  const storage = browserNavigator()?.storage;
  if (!storage?.persist) return;
  void storage
    .persisted?.()
    .then((already) => (already ? true : storage.persist!()))
    .catch(() => false);
}

export type SaveFileResult = "shared" | "downloaded" | "opened" | "cancelled" | "unavailable";

/**
 * Hands a text file to the person. On a phone the share sheet comes up (Save to Files,
 * Mail, AirDrop), which also works in the Home Screen app. Elsewhere, or if sharing is
 * refused, the file downloads. On native builds, opening the sheet does not prove that a file was saved.
 */
export async function shareOrDownload(text: string, filename: string, mime: string): Promise<SaveFileResult> {
  if (Platform.OS !== "web") {
    try {
      const Sharing = await import("expo-sharing");
      if (!(await Sharing.isAvailableAsync())) return "unavailable";
      const { File, Paths } = await import("expo-file-system");
      const exported = new File(Paths.cache, filename);
      try {
        exported.create({ overwrite: true });
        await exported.write(text);
        await Sharing.shareAsync(exported.uri, { mimeType: mime.split(";")[0], dialogTitle: filename });
        return "opened";
      } finally {
        if (exported.exists) exported.delete();
      }
    } catch {
      return "unavailable";
    }
  }
  const nav = browserNavigator();
  if (!nav || typeof document === "undefined") return "unavailable";
  const touch = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
  if (touch && typeof File === "function" && nav.share && nav.canShare) {
    const file = new File([text], filename, { type: mime });
    if (nav.canShare({ files: [file] })) {
      try {
        await nav.share({ files: [file], title: filename });
        return "shared";
      } catch (error) {
        if ((error as { name?: string } | null)?.name === "AbortError") return "cancelled";
        /* NotAllowedError and friends: download instead. */
      }
    }
  }
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  // Give the download time to start before the address goes away.
  setTimeout(() => {
    URL.revokeObjectURL(url);
    link.remove();
  }, 60_000);
  return "downloaded";
}

const HINT_KEY = "tiptracker.homeScreenHint";

/** True when the Home Screen hint was waved off within the last week on this browser. */
export function homeScreenHintSnoozed(now = Date.now()): boolean {
  try {
    const until = Number(globalThis.localStorage?.getItem(HINT_KEY) ?? "0");
    return Number.isFinite(until) && until > now;
  } catch {
    return false;
  }
}

export function snoozeHomeScreenHint(now = Date.now()): void {
  try {
    globalThis.localStorage?.setItem(HINT_KEY, String(now + 7 * 24 * 60 * 60 * 1000));
  } catch {
    /* Private mode can refuse localStorage; the hint just comes back. */
  }
}
