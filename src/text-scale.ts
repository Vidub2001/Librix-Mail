// Taille du texte réglée dans le système (lot IF5) : le moteur web la traduit
// par la taille de la racine du document, 16 px par défaut. Les tailles de
// texte en dépendent (unités relatives) ; ici, ce qui doit suivre en pixels.

/** Largeurs par défaut du volet des dossiers et de la liste, à taille de texte normale. */
export const PANE_WIDTHS = { folder: 248, list: 400 } as const;

/** Rapport entre la taille de texte du système et la taille normale ; jamais sous 1. */
export function textScale(rootPx: number): number {
  return Number.isFinite(rootPx) && rootPx > 16 ? rootPx / 16 : 1;
}

/**
 * Largeurs par défaut des colonnes : elles s'élargissent avec le texte, sans
 * prendre plus de 22 % et 30 % de la fenêtre, pour que le message garde sa
 * place à la largeur minimale.
 */
export function defaultPaneWidths(rootPx: number, windowWidth: number): { folder: number; list: number } {
  const scale = textScale(rootPx);
  const fit = (base: number, share: number) => Math.max(base, Math.min(Math.round(base * scale), Math.round(windowWidth * share)));
  return { folder: fit(PANE_WIDTHS.folder, 0.22), list: fit(PANE_WIDTHS.list, 0.3) };
}

/** Taille de la racine du document, en pixels. */
export function rootFontSize(): number {
  return Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
}
