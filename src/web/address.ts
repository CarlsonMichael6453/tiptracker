/**
 * Where the GitHub Pages copy is served. app.json (experiments.baseUrl), public/index.html,
 * app/+html.tsx, and public/manifest.webmanifest spell the same path, and
 * __tests__/address.test.ts keeps them in step.
 */
export const SITE_BASE = "/tiptracker/";

/**
 * The path the site is moving to on the same host, or null when no move is under way.
 * A copy that keeps opening from SITE_BASE after the move (public/sw.js keeps its files)
 * sends people here.
 */
export const NEXT_BASE: string | null = "/apron-pocket/";

/**
 * - stay: the old address still answers, or the new one doesn't yet.
 * - go: a browser tab. Browser storage belongs to the site's host, so the new address
 *   already has the same shifts.
 * - explain: a Home Screen app. It keeps its own storage, so its shifts only move with a backup.
 */
export type MoveAction = "stay" | "go" | "explain";

export function moveAction(check: { hereStatus: number; thereOk: boolean; homeScreenApp: boolean }): MoveAction {
  if (check.hereStatus !== 404 || !check.thereOk) return "stay";
  return check.homeScreenApp ? "explain" : "go";
}

/** The same screen at the new address: /tiptracker/history becomes /apron-pocket/history. */
export function movedPath(pathname: string, from: string = SITE_BASE, to: string | null = NEXT_BASE): string | null {
  if (to == null) return null;
  return pathname.startsWith(from) ? to + pathname.slice(from.length) : to;
}
