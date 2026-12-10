// Groupes de contacts (lot GR) : membres d'un groupe, comme le backend
// (`pim::group_addresses`). Un membre est l'`UID` d'une fiche (comparé sans
// `urn:uuid:` ni casse) ou une adresse (`mailto:`).
import { isPlausibleEmail } from "./text";
import type { Contact } from "./types";

/** Membres d'un groupe, au plus (comme `pimfmt::MAX_MEMBERS`). */
export const MAX_MEMBERS = 500;

/** `UID` comparable : sans `urn:uuid:`, en minuscules. */
export function uidKey(uid: string): string {
  const u = uid.trim();
  return (u.toLowerCase().startsWith("urn:uuid:") ? u.slice(9) : u).toLowerCase();
}

export interface Member {
  /** Référence telle qu'enregistrée dans le groupe. */
  ref: string;
  /** Fiche du membre, s'il en a une. */
  contact?: Contact;
  /** Adresse utilisée pour écrire au groupe. */
  email?: string;
  /** Membre sans adresse, ou dont la fiche n'existe plus. */
  problem?: "no-address" | "missing";
}

/** Membres du groupe, avec leur fiche et leur adresse. */
export function membersOf(group: Contact, all: readonly Contact[]): Member[] {
  const byUid = new Map(all.filter((c) => !c.group).map((c) => [uidKey(c.uid), c]));
  return (group.members ?? []).map((ref) => {
    if (ref.toLowerCase().startsWith("mailto:")) {
      const email = ref.slice(7).trim();
      return email.includes("@") ? { ref, email } : { ref, problem: "no-address" as const };
    }
    const contact = byUid.get(uidKey(ref));
    if (!contact) return { ref, problem: "missing" as const };
    const email = contact.emails.map((e) => e.trim()).find((e) => e.includes("@"));
    return email ? { ref, contact, email } : { ref, contact, problem: "no-address" as const };
  });
}

/** Adresses du groupe, sans doublon, et nombre de membres sans adresse. */
export function groupAddresses(group: Contact, all: readonly Contact[]): { emails: string[]; missing: number } {
  const emails: string[] = [];
  let missing = 0;
  for (const m of membersOf(group, all)) {
    if (!m.email) missing++;
    else if (!emails.some((e) => e.toLowerCase() === m.email!.toLowerCase())) emails.push(m.email);
  }
  return { emails, missing };
}

/** Fiches proposées pour devenir membres : pas des groupes, pas déjà membres, qui contiennent la saisie. */
export function memberCandidates(group: Contact, all: readonly Contact[], query: string, limit = 8): Contact[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const taken = new Set((group.members ?? []).map(uidKey));
  return all
    .filter((c) => !c.group && !taken.has(uidKey(c.uid)))
    .filter((c) => [c.name, c.organization, ...c.emails].some((s) => s.toLowerCase().includes(q)))
    .slice(0, limit);
}

/** Saisie qui ressemble à une adresse, à ajouter telle quelle (`mailto:`). */
export function looksLikeAddress(text: string): boolean {
  // Sans expression à retour arrière : temps linéaire, quelle que soit la saisie (comme le lot L2).
  const typed = text.trim();
  return !/[<>,;"]/.test(typed) && isPlausibleEmail(typed);
}
