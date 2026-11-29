// Tâches (lot TA) : agendas qui les acceptent, tri et échéances.
import { instant, toDateValue } from "./calendar";
import type { PimCollection, Task } from "./types";

/** Agenda « Sur cet ordinateur ». */
const LOCAL_CALENDAR = "local:calendar";

const accepts = (c: PimCollection, name: string) =>
  c.kind === "calendar" && (!c.components?.trim() || c.components.split(/\s+/).some((x) => x.toUpperCase() === name));

/**
 * Agenda où l'on peut créer des tâches : celui de cet ordinateur, ou un
 * agenda qui annonce les tâches (`VTODO`). Un agenda aux types inconnus n'est
 * pas proposé : certains serveurs (mailo) acceptent l'enregistrement d'une
 * tâche sans jamais la rendre ensuite, et elle disparaît à la synchronisation.
 */
export const holdsTasks = (c: PimCollection) =>
  c.url === LOCAL_CALENDAR || (c.kind === "calendar" && (c.components ?? "").split(/\s+/).some((x) => x.toUpperCase() === "VTODO"));

/** Agenda qui peut recevoir des rendez-vous (une liste de tâches seule : non). */
export const holdsEvents = (c: PimCollection) => accepts(c, "VEVENT");

/** Échéance en ms, ou null. */
export function taskDue(t: Task): number | null {
  if (!t.due.value) return null;
  const at = instant(t.due);
  return Number.isNaN(at) ? null : at;
}

export type DueState = "overdue" | "today" | "later" | "none";

/** En retard (jour passé), aujourd'hui, plus tard, ou sans échéance. */
export function dueState(t: Task, now: number): DueState {
  const due = taskDue(t);
  if (due === null || t.completed) return "none";
  const today = toDateValue(now);
  const day = toDateValue(due);
  return day < today ? "overdue" : day === today ? "today" : "later";
}

/** Priorité pour le tri : 1 la plus haute … 9, sans priorité après. */
const rank = (p: number) => (p >= 1 && p <= 9 ? p : 10);

/**
 * À faire d'abord, par échéance (sans échéance en dernier), puis priorité,
 * puis titre ; les terminées ensuite, les plus récentes d'abord.
 */
export function sortTasks(list: readonly Task[]): Task[] {
  return [...list].sort((a, b) => {
    if (a.completed !== b.completed) return a.completed ? 1 : -1;
    if (a.completed) return b.completedAt.localeCompare(a.completedAt);
    const [da, db] = [taskDue(a), taskDue(b)];
    if (da !== db) return da === null ? 1 : db === null ? -1 : da - db;
    return rank(a.priority) - rank(b.priority) || a.summary.localeCompare(b.summary);
  });
}

/** `AAAAMMJJ` → `AAAA-MM-JJ` (champ de date), vide si l'échéance est vide. */
export function dueInput(t: Task): string {
  const v = t.due.value;
  return v.length >= 8 ? `${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6, 8)}` : "";
}

/**
 * Échéance après modification du champ de date : inchangée si le jour est le
 * même (l'heure éventuelle est gardée), sinon date seule ; vide : aucune.
 */
export function withDueInput(t: Task, input: string): Task["due"] {
  if (input === dueInput(t)) return t.due;
  return input ? { value: input.replace(/-/g, ""), tzid: "" } : { value: "", tzid: "" };
}
