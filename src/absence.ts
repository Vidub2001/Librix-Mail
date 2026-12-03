// Réponse automatique d'absence (lot AB) : état gardé ici pour la barre
// d'état (« Absence active »), sans interroger les serveurs à chaque fois.
// La vérité est sur le serveur ; cet état est mis à jour à chaque lecture
// ou écriture depuis Paramètres › Absence.
import { useEffect, useState } from "react";
import type { Absence } from "./types";

const KEY = "librix.absence";
const CHANGED = "librix-absence";

/** Ce que la barre d'état a besoin de savoir, par compte. */
export interface AbsenceNote {
  enabled: boolean;
  start: string;
  end: string;
}

/** Réglages d'une absence neuve : une réponse par semaine à chaque expéditeur. */
export const DEFAULT_ABSENCE: Absence = {
  enabled: false,
  subject: "",
  message: "",
  start: "",
  end: "",
  contactsOnly: false,
  days: 7,
  previous: "",
};

function load(): Record<string, AbsenceNote> {
  try {
    const data = JSON.parse(localStorage.getItem(KEY) ?? "{}") as unknown;
    return data && typeof data === "object" ? (data as Record<string, AbsenceNote>) : {};
  } catch {
    return {};
  }
}

/** Note l'état d'un compte (`null` : fonction indisponible, oubliée). */
export function noteAbsence(accountId: string, absence: Absence | null, active: boolean) {
  const all = load();
  if (absence === null) delete all[accountId];
  else all[accountId] = { enabled: absence.enabled && active, start: absence.start, end: absence.end };
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    // stockage indisponible : la barre d'état ne le montrera pas
  }
  window.dispatchEvent(new Event(CHANGED));
}

/** Jour local `AAAA-MM-JJ`. */
export function localDay(d: Date): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

/** L'absence répond-elle aujourd'hui ? Pas avant son premier jour, ni après son dernier. */
export function answersOn(note: AbsenceNote, day: string): boolean {
  return note.enabled && (!note.start || note.start <= day) && (!note.end || day <= note.end);
}

/** Comptes dont l'absence répond aujourd'hui, à jour quand elle change. */
export function useActiveAbsences(): string[] {
  const compute = () => {
    const today = localDay(new Date());
    return Object.entries(load())
      .filter(([, note]) => answersOn(note, today))
      .map(([id]) => id);
  };
  const [ids, setIds] = useState(compute);
  useEffect(() => {
    const reload = () => setIds(compute());
    window.addEventListener(CHANGED, reload);
    window.addEventListener("storage", reload);
    // Le jour change : vérifié toutes les heures.
    const timer = window.setInterval(reload, 3_600_000);
    return () => {
      window.removeEventListener(CHANGED, reload);
      window.removeEventListener("storage", reload);
      window.clearInterval(timer);
    };
  }, []);
  return ids;
}
