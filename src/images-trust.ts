// Images distantes toujours affichées pour un expéditeur de confiance (lot IM).
// Le blocage par défaut reste : la confiance ne joue que si le serveur de
// réception a authentifié l'expéditeur (`senderVerified` : dmarc=pass, ou DKIM
// aligné), car l'adresse « De » se falsifie ; jamais pour un message chiffré
// ni pour un indésirable.
import type { Message } from "./types";

/**
 * Ce que le bandeau des images propose : `auto` (affichées d'office),
 * `offer` (« Toujours pour cet expéditeur »), `unverified` (expéditeur de
 * confiance non authentifié pour ce message), `none` (rien de plus).
 */
export type ImagesTrust = "auto" | "offer" | "unverified" | "none";

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function imagesTrust(
  m: Pick<Message, "fromEmail" | "senderVerified" | "senderCheck" | "encryption" | "flags">,
  trusted: string[],
  folderRole: string | undefined,
): ImagesTrust {
  if (m.encryption || m.senderCheck || !m.fromEmail.includes("@")) return "none";
  const junk = folderRole === "junk" || m.flags.keywords.some((k) => ["$junk", "$librixjunk"].includes(k.toLowerCase()));
  if (junk) return "none";
  const listed = trusted.some((e) => same(e, m.fromEmail));
  if (!m.senderVerified) return listed ? "unverified" : "none";
  return listed ? "auto" : "offer";
}

/** Liste des expéditeurs de confiance, avec `email` (une seule fois, en minuscules). */
export function withTrusted(list: string[], email: string): string[] {
  const e = email.trim().toLowerCase();
  return list.some((x) => same(x, e)) ? list : [...list, e].sort();
}

/** Liste des expéditeurs de confiance, sans `email`. */
export function withoutTrusted(list: string[], email: string): string[] {
  return list.filter((x) => !same(x, email));
}
