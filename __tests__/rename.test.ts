/// <reference types="node" />
import { readFileSync } from "fs";
import { join } from "path";
import { BACKUP_FORMAT, BACKUP_VERSION, backupFilename, parseBackup } from "../src/calc/backup";

const root = join(__dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");

describe("Apron Pocket name", () => {
  const app = JSON.parse(read("app.json")).expo;

  test("app.json carries the new name, slug, scheme, and ids", () => {
    expect(app.name).toBe("Apron Pocket");
    expect(app.slug).toBe("apron-pocket");
    expect(app.scheme).toBe("apronpocket");
    expect(app.ios.bundleIdentifier).toBe("com.apronpocket.app");
    expect(app.android.package).toBe("com.apronpocket.app");
    expect(app.web.name).toBe("Apron Pocket");
    expect(JSON.parse(read("package.json")).name).toBe("apron-pocket");
  });

  test("the Pages address and base path still say tiptracker, so the live link keeps working", () => {
    expect(app.experiments.baseUrl).toBe("/tiptracker");
    const manifest = JSON.parse(read("public/manifest.webmanifest"));
    expect(manifest.name).toBe("Apron Pocket");
    expect(manifest.short_name).toBe("Apron Pocket");
    expect(manifest.start_url).toBe("/tiptracker/");
    expect(manifest.scope).toBe("/tiptracker/");
    const iconSrcs = manifest.icons.map((icon: { src: string }) => icon.src);
    expect(iconSrcs).toContain("/tiptracker/icon.png");
    expect(iconSrcs).toContain("/tiptracker/icon-192.png");
    expect(iconSrcs).toContain("/tiptracker/icon-512.png");
  });

  test("the welcome page and the web shells use the new name", () => {
    expect(read("app/welcome.tsx")).toContain("Apron Pocket is a private record of your shifts, tips, and earnings before withholding.");
    for (const file of ["public/index.html", "app/+html.tsx"]) {
      const text = read(file);
      expect(text).toContain('content="Apron Pocket"');
      expect(text).not.toContain("Tip Tracker");
    }
  });

  test("no screen, message, or shell still says Tip Tracker", () => {
    const files = [
      "app/welcome.tsx",
      "app/data/delete.tsx",
      "app/(tabs)/settings.tsx",
      "app/pro.tsx",
      "src/config/pro.ts",
      "src/state/AppState.tsx",
      "src/db/database.ts",
      "src/calc/backup.ts",
      "src/feedback/message.ts",
      "src/ui/ReviewPrompt.tsx",
      "src/welcome/tour.ts",
      "src/welcome/appearanceTour.ts",
      "public/manifest.webmanifest",
    ];
    for (const file of files) expect({ file, text: read(file).includes("Tip Tracker") }).toEqual({ file, text: false });
  });

  test("backups use the new file name but still read the old tiptracker-backup v1 format", () => {
    expect(backupFilename(new Date(2026, 11, 3))).toBe("apron-pocket-backup-2026-12-03.json");
    // Restoring files saved before the rename depends on this staying put.
    expect(BACKUP_FORMAT).toBe("tiptracker-backup");
    expect(BACKUP_VERSION).toBe(1);
    const old = parseBackup(JSON.stringify({ format: "tiptracker-backup", version: 1, exportedAt: "2026-11-25T00:00:00.000Z", profiles: [], roles: [], shifts: [], budgets: [], goals: [], goalEntries: [], payStubs: [], settings: {} }));
    expect(old.ok || /shift|profile|setting|budget|goal|stub/i.test(old.error)).toBe(true);
    expect(old.ok === false && /not an Apron Pocket backup/.test(old.error)).toBe(false);
  });

  test("the first-paint placeholder follows the color scheme, with cream for light", () => {
    for (const file of ["public/index.html", "app/+html.tsx"]) {
      const text = read(file).toLowerCase();
      expect(text).toContain("#f3eee4");
      expect(text).toContain("prefers-color-scheme: dark");
      expect(text).toContain("#12140f");
      expect(text).not.toContain("background-color: #1a1e16");
    }
  });
});
