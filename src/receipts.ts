// Accusés de lecture reçus (lot AR, RFC 8098) : que faire d'une demande.
// « Demander » par défaut (décision de Fabrice du 28 novembre 2026) ; même
// réglé sur « Toujours », l'accusé n'est jamais envoyé sans demander quand
// l'adresse n'est pas celle de l'expéditeur, ou quand le message n'était pas
// adressé directement au compte (liste de diffusion, copie cachée).
import type { FolderRole, Message } from "./types";

export type ReceiptMode = "ask" | "never" | "always";

/** Réponse du backend quand l'accusé automatique doit être demandé (audit S9). */
export const RECEIPT_ASK = "receipt:ask";

/** Mot-clé d'un message dont l'accusé est envoyé ou refusé (RFC 3503). */
export const MDN_SENT = "$MDNSent";

export type ReceiptAction = "none" | "ask" | "auto";

export function receiptAction(
  message: Pick<Message, "receiptTo" | "receiptCheck" | "toList" | "ccList">,
  keywords: readonly string[] | undefined,
  mode: ReceiptMode,
  accountEmail: string,
  role: FolderRole | undefined,
): ReceiptAction {
  if (!message.receiptTo || mode === "never") return "none";
  // Ses propres messages, ses brouillons, la corbeille et les indésirables : rien.
  if (role === "sent" || role === "drafts" || role === "junk" || role === "trash") return "none";
  if ((keywords ?? []).some((k) => k.toLowerCase() === MDN_SENT.toLowerCase())) return "none";
  const me = accountEmail.trim().toLowerCase();
  const direct = [...message.toList, ...message.ccList].some((a) => a.trim().toLowerCase() === me);
  return mode === "always" && !message.receiptCheck && direct ? "auto" : "ask";
}
