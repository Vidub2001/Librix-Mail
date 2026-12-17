// Émoticônes tapées en texte (lot EM2) : la liste des conversions, et la
// règle qui reconnaît une émoticône seule. La conversion à la saisie est dans
// components/useTextEmojis.ts.

/** Conversions, courtes et fixes (montrées dans l'aide de la rédaction). */
export const TEXT_EMOJIS: readonly (readonly [string, string])[] = [
  [":)", "🙂"],
  [":-)", "🙂"],
  [":(", "🙁"],
  [":-(", "🙁"],
  [":D", "😃"],
  [":-D", "😃"],
  [";)", "😉"],
  [";-)", "😉"],
  [":P", "😛"],
  [":-P", "😛"],
  [":p", "😛"],
  [":O", "😮"],
  [":-O", "😮"],
  [":o", "😮"],
  [":'(", "😢"],
  [":|", "😐"],
  [":-|", "😐"],
  [":*", "😘"],
  [":-*", "😘"],
  ["<3", "❤️"],
  ["</3", "💔"],
  // Deux zéros (demande de Fabrice) : seul, donc jamais dans une heure comme 12:00.
  [":00", "😱"],
  // Mot seul, comme les autres : pas dans « trolol » (demande de Fabrice).
  ["lol", "😂"],
  ["Lol", "😂"],
  ["LOL", "😂"],
];

/** Les plus longues d'abord : `:-)` avant `)`. */
const BY_LENGTH = [...TEXT_EMOJIS].sort((a, b) => b[0].length - a[0].length);

/**
 * Émoticône en texte qui termine `before`, seule (début du texte ou espace
 * avant elle) : `bonjour :)` oui, `http://` ou `a:)` non.
 */
export function textEmojiAt(before: string): { token: string; emoji: string } | null {
  for (const [token, emoji] of BY_LENGTH) {
    if (!before.endsWith(token)) continue;
    const ahead = before.length - token.length;
    if (ahead === 0 || /\s/.test(before.charAt(ahead - 1))) return { token, emoji };
  }
  return null;
}

/** Caractère tapé qui déclenche la conversion : espace, ponctuation de fin. */
export function isTrigger(typed: string): boolean {
  return /^[\s.,!?]$/.test(typed);
}

/** Espaces insécables comptées comme des espaces. */
export function plainSpaces(text: string): string {
  return text.replace(/\u00a0/g, " ");
}
