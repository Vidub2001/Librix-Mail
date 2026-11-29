// Colonne Agenda de la vue courrier (lot AG) : rendez-vous de la semaine,
// jour par jour, et choix de l'afficher, gardé d'une session à l'autre.
import { addDays, occurrences, type Occurrence } from "./calendar";
import type { CalEvent } from "./types";

const SHOWN_KEY = "librix.agendaColumn";
const WEEK_MAX_KEY = "librix.agendaWeekMax";
/** Place gardée pour les tâches quand la séparation a été déplacée (px). */
export const MIN_TASKS_HEIGHT = 80;
/** Hauteur la plus petite de la semaine quand la séparation est remontée (px). */
export const MIN_WEEK_HEIGHT = 120;

/** Un jour de la colonne : minuit local, et ses rendez-vous dans l'ordre. */
export interface AgendaDay {
  day: number;
  items: Occurrence[];
}

/**
 * Les 7 jours à partir de `start` (minuit local), chacun avec les rendez-vous
 * qui le touchent : un rendez-vous sur plusieurs jours apparaît chaque jour.
 * Journées entières d'abord, puis par heure de début, puis par titre.
 */
export function agendaWeek(events: readonly CalEvent[], start: number): AgendaDay[] {
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const all = occurrences([...events], start, addDays(start, 7));
  return days.map((day, i) => {
    const end = i + 1 < days.length ? days[i + 1] : addDays(start, 7);
    const items = all
      .filter((o) => (o.end > o.start ? o.start < end && o.end > day : o.start >= day && o.start < end))
      .sort(
        (a, b) =>
          Number(b.allDay) - Number(a.allDay) || a.start - b.start || a.event.summary.localeCompare(b.event.summary),
      );
    return { day, items };
  });
}

/** Colonne affichée ? Non par défaut. */
export function loadAgendaShown(): boolean {
  try {
    return localStorage.getItem(SHOWN_KEY) === "1";
  } catch {
    return false;
  }
}

export function saveAgendaShown(shown: boolean) {
  try {
    localStorage.setItem(SHOWN_KEY, shown ? "1" : "0");
  } catch {
    // stockage indisponible : choix valable pour cette session
  }
}

/**
 * Hauteur de la semaine choisie à la séparation, bornée : au
 * moins `MIN_WEEK_HEIGHT`, et les tâches gardent `MIN_TASKS_HEIGHT` sur
 * `space`, la place partagée entre la semaine et les tâches (sous le petit mois).
 */
export function clampWeekHeight(height: number, space: number): number {
  const max = Math.max(MIN_WEEK_HEIGHT, space - MIN_TASKS_HEIGHT);
  return Math.round(Math.min(max, Math.max(MIN_WEEK_HEIGHT, height)));
}

/**
 * Hauteur de la semaine choisie à la séparation (px) ; null (par défaut) :
 * celle de ses rendez-vous, les tâches juste après sur le reste de la colonne.
 */
export function loadWeekMax(): number | null {
  try {
    const raw = localStorage.getItem(WEEK_MAX_KEY);
    const v = Number(raw);
    return raw !== null && Number.isFinite(v) && v >= MIN_WEEK_HEIGHT ? v : null;
  } catch {
    return null;
  }
}

/** Hauteur choisie, ou null pour revenir à tous les rendez-vous. */
export function saveWeekMax(height: number | null) {
  try {
    if (height === null) localStorage.removeItem(WEEK_MAX_KEY);
    else localStorage.setItem(WEEK_MAX_KEY, String(height));
  } catch {
    // stockage indisponible : hauteur valable pour cette session
  }
}
