// Destinataires d'un message (lot DT) : tous les « À » et les « Cc », avec
// leur nom. Un corps gardé avant la 0.8.1 n'a que les adresses : elles sont
// montrées seules, sauf le premier « À », dont le nom était déjà gardé.
import type { Message } from "./types";

/** Un destinataire : nom à montrer (l'adresse s'il n'en a pas) et adresse. */
export interface Person {
  name: string;
  email: string;
}

/** « Nom <adresse> » ou « adresse » → nom et adresse. */
export function person(shown: string): Person {
  const m = /^(.*?)\s*<([^<>]*)>\s*$/.exec(shown.trim());
  if (!m) {
    const alone = shown.trim();
    return { name: alone, email: alone };
  }
  const email = m[2].trim();
  const name = m[1].trim().replace(/^"(.*)"$/, "$1").trim();
  return { name: name || email, email };
}

function people(names: string[] | undefined, emails: string[], first: Person | null): Person[] {
  if (names && names.length > 0) return names.map(person);
  return emails.map((e) => (first && first.email.toLowerCase() === e.toLowerCase() ? first : { name: e, email: e }));
}

/** Destinataires « À » et « Cc » d'un message, dans l'ordre de ses en-têtes. */
export function recipients(m: Pick<Message, "to" | "toList" | "ccList" | "toNames" | "ccNames">): { to: Person[]; cc: Person[] } {
  const first = m.to ? person(m.to) : null;
  const to = people(m.toNames, m.toList, first);
  return {
    // Corps ancien sans liste d'adresses : le seul destinataire connu.
    to: to.length === 0 && first ? [first] : to,
    cc: people(m.ccNames, m.ccList, null),
  };
}

/** Destinataire en texte : « Nom <adresse> », ou l'adresse seule. */
export function personText(p: Person): string {
  return p.name && p.name !== p.email ? `${p.name} <${p.email}>` : p.email;
}

/** Nombre de destinataires montrés avant « et n autres » (liste repliée). */
export const FOLDED_RECIPIENTS = 3;
