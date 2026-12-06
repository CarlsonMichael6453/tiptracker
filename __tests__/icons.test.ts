/// <reference types="node" />
import { readFileSync } from "fs";
import { join } from "path";

const root = join(__dirname, "..");
const read = (path: string) => readFileSync(join(root, path));
const readText = (path: string) => readFileSync(join(root, path), "utf8");

/** Minimal PNG header reader: width, height, color type. 2 = truecolor (no alpha), 6 = truecolor+alpha. */
function pngInfo(path: string): { width: number; height: number; colorType: number } {
  const buf = read(path);
  expect(buf.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))).toBe(true);
  expect(buf.toString("ascii", 12, 16)).toBe("IHDR");
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), colorType: buf[25] };
}
const BRAND = "#0E0E0E";

describe("Apron Pocket branding icons", () => {
  test("the app icon is a 1024 opaque PNG with no alpha, for iOS", () => {
    const info = pngInfo("assets/icon.png");
    expect(info).toEqual({ width: 1024, height: 1024, colorType: 2 });
  });

  test("the adaptive icon and splash are 1024 PNGs on the brand background", () => {
    expect(pngInfo("assets/adaptive-icon.png")).toMatchObject({ width: 1024, height: 1024 });
    expect(pngInfo("assets/splash-icon.png")).toEqual({ width: 1024, height: 1024, colorType: 2 });
  });

  test("web favicons, manifest icons, and the apple-touch icon are present", () => {
    expect(pngInfo("assets/favicon.png")).toEqual({ width: 48, height: 48, colorType: 2 });
    expect(pngInfo("public/favicon.png")).toEqual({ width: 48, height: 48, colorType: 2 });
    expect(pngInfo("public/icon-192.png")).toEqual({ width: 192, height: 192, colorType: 2 });
    expect(pngInfo("public/icon-512.png")).toEqual({ width: 512, height: 512, colorType: 2 });
    expect(pngInfo("public/icon.png")).toEqual({ width: 512, height: 512, colorType: 2 });
    expect(pngInfo("public/apple-touch-icon.png")).toEqual({ width: 180, height: 180, colorType: 2 });
    expect(pngInfo("public/icon-maskable-192.png")).toEqual({ width: 192, height: 192, colorType: 2 });
    expect(pngInfo("public/icon-maskable-512.png")).toEqual({ width: 512, height: 512, colorType: 2 });
    const ico = read("public/favicon.ico");
    expect(ico[0]).toBe(0);
    expect(ico[1]).toBe(0);
    expect(ico[2]).toBe(1); // ICO
    expect(ico[4]).toBeGreaterThanOrEqual(3); // 16, 32, 48
  });

  test("app.json, the splash plugin, and the web manifest use #0E0E0E", () => {
    const app = JSON.parse(readText("app.json")).expo;
    expect(app.android.adaptiveIcon.backgroundColor).toBe(BRAND);
    expect(app.android.adaptiveIcon.foregroundImage).toBe("./assets/adaptive-icon.png");
    expect(app.icon).toBe("./assets/icon.png");
    expect(app.web.favicon).toBe("./assets/favicon.png");
    expect(app.web.themeColor).toBe(BRAND);
    expect(app.web.backgroundColor).toBe(BRAND);
    const splash = app.plugins.find((plugin: unknown) => Array.isArray(plugin) && plugin[0] === "expo-splash-screen");
    expect(splash[1].image).toBe("./assets/splash-icon.png");
    expect(splash[1].backgroundColor).toBe(BRAND);
    expect(splash[1].resizeMode).toBe("contain");
    expect(splash[1].dark.image).toBe("./assets/splash-icon.png");
    expect(splash[1].dark.backgroundColor).toBe(BRAND);

    const manifest = JSON.parse(readText("public/manifest.webmanifest"));
    expect(manifest.theme_color).toBe(BRAND);
    expect(manifest.background_color).toBe(BRAND);
    const byPurpose = (purpose: string) => manifest.icons.filter((icon: { purpose: string }) => icon.purpose === purpose);
    expect(byPurpose("any").map((icon: { sizes: string }) => icon.sizes).sort()).toEqual(["192x192", "512x512", "512x512"]);
    expect(byPurpose("maskable").map((icon: { sizes: string }) => icon.sizes).sort()).toEqual(["192x192", "512x512"]);
  });

  test("the HTML shells point at the new favicon files and keep the cream first-paint", () => {
    for (const file of ["public/index.html", "app/+html.tsx"]) {
      const text = readText(file);
      expect(text).toContain("/apron-pocket/favicon.ico");
      expect(text).toContain("/apron-pocket/favicon.png");
      expect(text).toContain("/apron-pocket/apple-touch-icon.png");
      expect(text).toContain("#0E0E0E");
    }
    for (const file of ["public/index.html", "app/+html.tsx"]) {
      const text = readText(file).toLowerCase();
      expect(text).toContain("#f3eee4");
      expect(text).toContain("prefers-color-scheme: dark");
      expect(text).toContain("#12140f");
    }
  });
});
