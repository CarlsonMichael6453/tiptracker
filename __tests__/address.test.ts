/// <reference types="node" />
import { readdirSync, readFileSync, statSync } from "fs";
import { join } from "path";
import { moveAction, movedPath, newAddressReady, NEXT_BASE, SITE_BASE } from "../src/web/address";

const root = join(__dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");

describe("the web address", () => {
  test("every file that names the Pages path agrees with SITE_BASE", () => {
    expect(SITE_BASE.startsWith("/") && SITE_BASE.endsWith("/")).toBe(true);
    const app = JSON.parse(read("app.json")).expo;
    expect(`${app.experiments.baseUrl}/`).toBe(SITE_BASE);
    const manifest = JSON.parse(read("public/manifest.webmanifest"));
    expect(manifest.start_url).toBe(SITE_BASE);
    expect(manifest.scope).toBe(SITE_BASE);
    for (const icon of manifest.icons as { src: string }[]) expect(icon.src.startsWith(SITE_BASE)).toBe(true);
    for (const file of ["public/index.html", "app/+html.tsx"]) {
      const text = read(file);
      expect(text).toContain(`register("${SITE_BASE}sw.js", { scope: "${SITE_BASE}" })`);
      expect(text).toContain(`fetch("${SITE_BASE}version.json`);
      expect(text).toContain(`href="${SITE_BASE}manifest.webmanifest"`);
    }
  });

  test("the offline worker takes its path from where it is registered", () => {
    const worker = read("public/sw.js");
    expect(worker).toContain("new URL(self.registration.scope).pathname");
    expect(worker).not.toMatch(/["'`]\/(tiptracker|apron-pocket)\//);
  });

  test("a move goes somewhere else on the same host", () => {
    if (NEXT_BASE == null) return;
    expect(NEXT_BASE).not.toBe(SITE_BASE);
    expect(NEXT_BASE.startsWith("/") && NEXT_BASE.endsWith("/")).toBe(true);
  });
});

describe("after a move", () => {
  test("a copy stays put until the old address is gone and the new one answers", () => {
    expect(moveAction({ hereStatus: 200, thereOk: true, homeScreenApp: false })).toBe("stay");
    expect(moveAction({ hereStatus: 200, thereOk: true, homeScreenApp: true })).toBe("stay");
    expect(moveAction({ hereStatus: 404, thereOk: false, homeScreenApp: false })).toBe("stay");
    expect(moveAction({ hereStatus: 500, thereOk: true, homeScreenApp: false })).toBe("stay");
  });

  test("a browser tab goes, and a Home Screen app explains how to bring its shifts", () => {
    expect(moveAction({ hereStatus: 404, thereOk: true, homeScreenApp: false })).toBe("go");
    expect(moveAction({ hereStatus: 404, thereOk: true, homeScreenApp: true })).toBe("explain");
  });

  test("the new address only counts once it serves a different build", () => {
    expect(newAddressReady({ ok: true, build: "b2" }, "b1")).toBe(true);
    // Right after the rename, Pages serves this same build at the new path for a few minutes.
    expect(newAddressReady({ ok: true, build: "b1" }, "b1")).toBe(false);
    expect(newAddressReady({ ok: false, build: null }, "b1")).toBe(false);
    expect(newAddressReady({ ok: true, build: undefined }, "b1")).toBe(false);
    expect(newAddressReady({ ok: true, build: "b2" }, null)).toBe(true);
  });

  test("the tab lands on the same screen at the new address", () => {
    expect(movedPath("/tiptracker/", "/tiptracker/", "/apron-pocket/")).toBe("/apron-pocket/");
    expect(movedPath("/tiptracker/history", "/tiptracker/", "/apron-pocket/")).toBe("/apron-pocket/history");
    expect(movedPath("/tiptracker/shift/abc", "/tiptracker/", "/apron-pocket/")).toBe("/apron-pocket/shift/abc");
    expect(movedPath("/elsewhere", "/tiptracker/", "/apron-pocket/")).toBe("/apron-pocket/");
    expect(movedPath("/tiptracker/history", "/tiptracker/", null)).toBe(null);
  });
});

describe("launch wording", () => {
  function sourceFiles(dir: string): string[] {
    return readdirSync(join(root, dir)).flatMap((name) => {
      const path = join(dir, name);
      if (statSync(join(root, path)).isDirectory()) return sourceFiles(path);
      return /\.(ts|tsx)$/.test(name) ? [path] : [];
    });
  }

  test("no screen says the app is in testing or that purchases are coming soon", () => {
    const stale = /while testing|during testing|for testing|coming soon|unlocked for/i;
    const hits = [...sourceFiles("app"), ...sourceFiles("src")].filter((file) => stale.test(read(file)));
    expect(hits).toEqual([]);
    expect(read("README.md")).not.toMatch(/private testing|not a public launch/i);
  });
});
