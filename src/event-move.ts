// Rendez-vous déplacé à la souris (lot AGD) : même durée, nouveau début.
// Calcul seul, sans interface ni enregistrement, pour être testé.
import { addDays, dayDiff, durationMs, eventZone, instant, toDateValue, toUtcStamp, toWallValue, type Occurrence } from "./calendar";
import type { CalEvent, When } from "./types";

/**
 * Portée d'un déplacement : une occurrence seule d'une série (exception
 * avec `RECURRENCE-ID`), ou la série entière. Un rendez-vous simple, ou une
 * occurrence déjà modifiée, se déplace toujours seul (« one »).
 */
export type MoveScope = "one" | "series";

/** Vrai si le déplacement doit demander la portée : occurrence d'une série. */
export function asksScope(o: Occurrence): boolean {
  return !!o.event.rrule && !o.event.recurrenceId;
}

/** Valeur d'heure dans le format d'origine : UTC (`…Z`) reste UTC, sinon heure murale du fuseau. */
function when(t: number, like: When, allDay: boolean): When {
  if (allDay) return { value: toDateValue(t), tzid: "" };
  if (like.value.endsWith("Z")) return { value: toUtcStamp(t), tzid: "" };
  const tzid = eventZone(like.tzid);
  return { value: toWallValue(t, tzid), tzid };
}

/**
 * Événement à enregistrer pour que l'occurrence `o` commence à `start`.
 * Journée entière : décalage en jours de calendrier (changement d'heure, F10) ;
 * sinon en millisecondes. La durée ne change jamais.
 */
export function movedEvent(o: Occurrence, start: number, scope: MoveScope): CalEvent {
  const ev = o.event;
  const days = dayDiff(o.start, start);
  const shift = (t: number) => (o.allDay ? addDays(t, days) : t + (start - o.start));
  if (scope === "series" && asksScope(o)) {
    // Série : son premier début décalé du même écart, sa durée gardée.
    const first = instant(ev.start);
    const firstEnd = ev.end.value ? instant(ev.end) : first + (durationMs(ev.duration) || (o.allDay ? 86_400_000 : 3_600_000));
    const newStart = shift(first);
    const newEnd = o.allDay ? addDays(newStart, dayDiff(first, firstEnd)) : newStart + (firstEnd - first);
    return { ...ev, start: when(newStart, ev.start, o.allDay), end: when(newEnd, ev.start, o.allDay), duration: "" };
  }
  const newStart = shift(o.start);
  const newEnd = o.allDay ? addDays(newStart, dayDiff(o.start, o.end)) : newStart + (o.end - o.start);
  const moved: CalEvent = { ...ev, start: when(newStart, ev.start, o.allDay), end: when(newEnd, ev.start, o.allDay), duration: "" };
  if (asksScope(o)) {
    // Occurrence seule d'une série : exception, repérée par sa valeur d'origine (F8).
    return { ...moved, rrule: "", exdates: [], recurrenceId: o.occurrenceValue };
  }
  return moved;
}
