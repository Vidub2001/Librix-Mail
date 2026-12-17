// Raccourcis clavier de la fenêtre principale (lot V) : une seule liste, pour
// les touches reconnues, les infobulles et la fenêtre d'aide (« ? »).
import { t } from "./i18n";

export type ShortcutId =
  | "reply"
  | "replyAll"
  | "forward"
  | "compose"
  | "send"
  | "saveDraft"
  | "emoji"
  | "seen"
  | "flag"
  | "archive"
  | "delete"
  | "junk"
  | "next"
  | "previous"
  | "search"
  | "print"
  | "label"
  | "unlabel"
  | "link"
  | "linkBack"
  | "zone"
  | "palette"
  | "help";

interface Shortcut {
  id: ShortcutId;
  /** Touches telles qu'affichées (« Maj+R », « Ctrl+N »). */
  keys: () => string;
  /** Mêmes touches pour `aria-keyshortcuts` (« Shift+R », « Control+N »). */
  aria: string;
  label: () => string;
}

/** Dans l'ordre de la fenêtre d'aide. */
export const SHORTCUTS: Shortcut[] = [
  { id: "compose", keys: () => t("Ctrl+N"), aria: "Control+N", label: () => t("Nouveau message") },
  { id: "reply", keys: () => "R", aria: "R", label: () => t("Répondre") },
  { id: "replyAll", keys: () => t("Maj+R"), aria: "Shift+R", label: () => t("Répondre à tous") },
  { id: "forward", keys: () => "F", aria: "F", label: () => t("Transférer") },
  { id: "send", keys: () => t("Ctrl+Entrée"), aria: "Control+Enter", label: () => t("Envoyer (fenêtre de rédaction)") },
  { id: "saveDraft", keys: () => t("Ctrl+S"), aria: "Control+S", label: () => t("Enregistrer le brouillon (fenêtre de rédaction)") },
  { id: "emoji", keys: () => t("Ctrl+Maj+E"), aria: "Control+Shift+E", label: () => t("Insérer une émoticône (fenêtre de rédaction)") },
  { id: "seen", keys: () => "M", aria: "M", label: () => t("Marquer comme lu ou non lu") },
  { id: "flag", keys: () => "S", aria: "S", label: () => t("Ajouter ou retirer l'indicateur") },
  { id: "archive", keys: () => "A", aria: "A", label: () => t("Archiver") },
  { id: "delete", keys: () => t("Suppr"), aria: "Delete", label: () => t("Supprimer") },
  { id: "junk", keys: () => t("Maj+J"), aria: "Shift+J", label: () => t("Signaler comme indésirable, ou non") },
  { id: "next", keys: () => t("J ou ↓"), aria: "J", label: () => t("Message suivant") },
  { id: "previous", keys: () => t("K ou ↑"), aria: "K", label: () => t("Message précédent") },
  { id: "search", keys: () => "/", aria: "/", label: () => t("Rechercher") },
  { id: "print", keys: () => t("Ctrl+P"), aria: "Control+P", label: () => t("Imprimer le message") },
  { id: "label", keys: () => t("1 à 9"), aria: "1", label: () => t("Ajouter ou retirer l'étiquette de ce numéro") },
  { id: "unlabel", keys: () => "0", aria: "0", label: () => t("Retirer toutes les étiquettes") },
  { id: "link", keys: () => t("L, Maj+L"), aria: "L", label: () => t("Lien suivant, lien précédent du message ouvert") },
  { id: "zone", keys: () => t("F6, Maj+F6"), aria: "F6", label: () => t("Zone suivante, zone précédente de la fenêtre") },
  { id: "palette", keys: () => t("Ctrl+K"), aria: "Control+K", label: () => t("Ouvrir la palette de commandes") },
  { id: "help", keys: () => t("? ou F1"), aria: "F1", label: () => t("Afficher cette aide") },
];

/** Raccourci d'une action, s'il y en a un. */
export function shortcut(id: string): Shortcut | undefined {
  return SHORTCUTS.find((x) => x.id === id);
}

/** Touches d'un raccourci, pour une infobulle : « Répondre (R) ». */
export function withKeys(label: string, id: ShortcutId): string {
  const s = SHORTCUTS.find((x) => x.id === id);
  return s ? `${label} (${s.keys()})` : label;
}

/**
 * F1 (lot IF7) : l'aide, dans toutes les fenêtres et depuis un champ de saisie,
 * où « ? » est du texte.
 */
export function isHelpKey(e: Pick<KeyboardEvent, "key" | "ctrlKey" | "altKey" | "metaKey" | "shiftKey">): boolean {
  return e.key === "F1" && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey;
}

/**
 * Touches qui valent pour toute la fenêtre, champs de saisie compris : l'aide
 * (F1) et la palette de commandes (Ctrl+K). Pressées dans le corps d'un
 * message, elles sont rendues à la fenêtre.
 */
export function isWindowKey(e: Pick<KeyboardEvent, "key" | "ctrlKey" | "altKey" | "metaKey" | "shiftKey">): boolean {
  return isHelpKey(e) || shortcutFor(e) === "palette";
}

/**
 * Raccourci d'une touche pressée hors d'un champ de saisie, ou null. Les
 * lettres seules ne valent que sans Ctrl, Alt ni Cmd : Ctrl+A reste « tout
 * sélectionner » dans la liste, Ctrl+R n'est pas « Répondre ».
 */
export function shortcutFor(e: Pick<KeyboardEvent, "key" | "ctrlKey" | "altKey" | "metaKey" | "shiftKey">): ShortcutId | null {
  const command = e.ctrlKey || e.metaKey;
  if (e.altKey) return null;
  if (isHelpKey(e)) return "help";
  if (command) {
    if (e.shiftKey) return null;
    const withCommand: Record<string, ShortcutId> = { n: "compose", p: "print", k: "palette" };
    return withCommand[e.key.toLowerCase()] ?? null;
  }
  // Étiquettes (lot ET), comme Thunderbird : 1 à 9 dans l'ordre de la liste, 0 les retire toutes.
  // Maj permise : les chiffres du clavier français la demandent.
  if (/^[0-9]$/.test(e.key)) return e.key === "0" ? "unlabel" : "label";
  switch (e.key) {
    case "?":
      return "help";
    case "/":
      return "search";
    case "Delete":
      return "delete";
  }
  // Majuscule : seul « Maj+R » a un sens ; une lettre en verrouillage des majuscules compte comme sans Maj.
  const key = e.key.length === 1 ? e.key.toLowerCase() : "";
  if (e.shiftKey) return key === "r" ? "replyAll" : key === "l" ? "linkBack" : key === "j" ? "junk" : null;
  const plain: Record<string, ShortcutId> = {
    r: "reply",
    f: "forward",
    m: "seen",
    s: "flag",
    a: "archive",
    j: "next",
    k: "previous",
    l: "link",
  };
  return plain[key] ?? null;
}
