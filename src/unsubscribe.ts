// Désabonnement des listes et lettres d'information (lot DS) : quand proposer
// le bouton, et ce qu'en dit la confirmation. La décision de fond (message
// authentifié, adresse utilisable) est prise par le backend (`unsubscribe.rs`).
//
// Module sans dépendance : testé par `node --test tests/frontend/`.
import type { FolderRole, Message } from "./types";

/** Mot-clé posé sur un message dont la liste est quittée (même valeur que le backend). */
export const UNSUBSCRIBED = "$LibrixUnsubscribed";

/** Façon de se désabonner proposée par un message (voir `unsubscribe.rs`). */
export type UnsubscribeWay = "one-click" | "mail" | "link";

/** Dossiers où le bouton n'est jamais proposé. */
const NEVER: ReadonlySet<FolderRole> = new Set(["junk", "trash", "sent", "drafts"]);

/**
 * Façon de se désabonner à proposer pour `message`, ou `null` : rien de
 * proposé, déjà fait, ou dossier des indésirables, de la corbeille, des
 * envoyés ou des brouillons.
 */
export function unsubscribeOffer(
  message: Pick<Message, "unsubscribe">,
  keywords: readonly string[] | undefined,
  role: FolderRole | undefined,
): UnsubscribeWay | null {
  const way = message.unsubscribe;
  if (way !== "one-click" && way !== "mail" && way !== "link") return null;
  if (role && NEVER.has(role)) return null;
  if (keywords?.some((k) => k.toLowerCase() === UNSUBSCRIBED.toLowerCase())) return null;
  return way;
}

/** Ce que la confirmation nomme : l'adresse du message (`mail`), ou le site de la page (`link`). */
export function unsubscribeTarget(way: UnsubscribeWay, to: string): string {
  if (way === "mail") {
    const address = to.replace(/^mailto:/i, "").split("?")[0] ?? "";
    try {
      return decodeURIComponent(address);
    } catch {
      return address;
    }
  }
  try {
    return new URL(to).hostname;
  } catch {
    return to;
  }
}
