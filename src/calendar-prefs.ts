// Agendas affichés et couleurs (réglages de la vue Agenda), partagés avec la
// colonne Agenda de la vue courrier (lot AG) : mêmes agendas masqués, mêmes
// couleurs des deux côtés.
import type { Account, PimCollection } from "./types";

export type CalendarMode = "week" | "month" | "year";

export const PALETTE = [
  "#1e88e5", "#0f6cbd", "#00838f", "#2e7d32", "#7cb342", "#f9a825",
  "#ef6c00", "#c62828", "#ad1457", "#6a1b9a", "#4e342e", "#6b7280",
];

const PREFS_KEY = "librix.calendars";

export interface CalendarPrefs {
  hidden: string[];
  colors: Record<string, string>;
  mode: CalendarMode;
  /** Vue semaine : journée entière (0 h – 24 h) ; sinon 8 h – 20 h (lot AGD). */
  fullDay?: boolean;
}

export function loadCalendarPrefs(): CalendarPrefs {
  try {
    return { hidden: [], colors: {}, mode: "week", ...(JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}") as Partial<CalendarPrefs>) };
  } catch {
    return { hidden: [], colors: {}, mode: "week" };
  }
}

export function saveCalendarPrefs(p: CalendarPrefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(p));
  } catch {
    // stockage indisponible : réglage valable pour cette session
  }
}

/**
 * Couleur par défaut de chaque agenda : celle du serveur si aucun autre agenda
 * ne l'a déjà, sinon la première couleur libre de la palette (deux comptes
 * Mailo renvoient la même). Les couleurs choisies à la main restent prioritaires.
 */
export function defaultColors(calendars: readonly PimCollection[], accounts: readonly Account[], chosen: Record<string, string>): Record<string, string> {
  const rank = (id: string) => (id === "local" ? Number.MAX_SAFE_INTEGER : accounts.findIndex((a) => a.id === id));
  const ordered = calendars
    .map((c, i) => ({ c, i }))
    .sort((x, y) => rank(x.c.account) - rank(y.c.account) || x.i - y.i)
    .map((x) => x.c);
  const norm = (color: string) => color.trim().toLowerCase();
  const used = new Set(Object.values(chosen).map(norm));
  const out: Record<string, string> = {};
  for (const c of ordered) {
    if (chosen[c.url]) continue;
    let color = c.color && /^#[0-9a-f]{6}$/i.test(c.color) ? c.color : "";
    if (!color || used.has(norm(color))) {
      color = PALETTE.find((p) => !used.has(norm(p)) && p !== "#6b7280") ?? PALETTE[Object.keys(out).length % PALETTE.length];
    }
    used.add(norm(color));
    out[c.url] = color;
  }
  return out;
}

/** Couleur affichée d'un agenda : choisie, par défaut, celle du compte, sinon bleu. */
export function calendarColor(
  url: string,
  account: string,
  chosen: Record<string, string>,
  defaults: Record<string, string>,
  accounts: readonly Account[],
): string {
  return chosen[url] || defaults[url] || accounts.find((a) => a.id === account)?.color || "#1e88e5";
}
