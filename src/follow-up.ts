// Relances (lot RL) : « Me prévenir si pas de réponse » sur un message envoyé.
// Le suivi est gardé par le backend (cache chiffré, par `Message-ID`) ; une
// réponse reconnue en cache, ou une réponse envoyée d'ici, y met fin. À
// l'échéance, si Librix Mail tourne, une notification, et le message passe
// dans « À relancer ».
import { t } from "./i18n";
import type { FollowUp } from "./types";

/** Identifiant de l'entrée « À relancer » du volet des dossiers : pas un dossier d'un compte. */
export const FOLLOW_UP_ID = "follow-ups";

export interface FollowUpChoice {
  label: string;
  /** Échéance, en secondes Unix. */
  at: number;
}

/** Choix rapides : dans 3 jours et dans une semaine, à 9 h. */
export function followUpChoices(now: Date): FollowUpChoice[] {
  const at = (days: number) => Math.floor(new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, 9, 0, 0, 0).getTime() / 1000);
  return [
    { label: t("Dans 3 jours"), at: at(3) },
    { label: t("Dans une semaine"), at: at(7) },
  ];
}

/** Échéance passée : le message est « à relancer ». */
export const isDue = (f: FollowUp, now: number): boolean => f.due <= now;

/** Clé d'une relance : compte et `Message-ID`. */
export const followUpKey = (f: FollowUp): string => `${f.accountId} ${f.messageId}`;

/**
 * Relances arrivées à échéance et pas encore annoncées ; elles sont notées
 * dans `announced`, pour n'être annoncées qu'une fois par session.
 */
export function newlyDue(list: readonly FollowUp[], now: number, announced: Set<string>): FollowUp[] {
  const due = list.filter((f) => isDue(f, now) && !announced.has(followUpKey(f)));
  for (const f of due) announced.add(followUpKey(f));
  return due;
}

/** Relance d'un message envoyé, s'il est suivi. */
export function followUpOf(list: readonly FollowUp[], sentId: number): FollowUp | undefined {
  return list.find((f) => f.sentId === sentId);
}

/** Les relances à échéance d'abord (la plus ancienne en tête), puis les autres. */
export function splitFollowUps(list: readonly FollowUp[], now: number): { due: FollowUp[]; waiting: FollowUp[] } {
  const byDue = [...list].sort((a, b) => a.due - b.due);
  return { due: byDue.filter((f) => isDue(f, now)), waiting: byDue.filter((f) => !isDue(f, now)) };
}
