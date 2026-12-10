// Passage de zone en zone au clavier (lot IF2) : F6 va à la zone suivante de
// la fenêtre, Maj+F6 à la précédente, quel que soit le module affiché. Dans
// une zone, Tab et les flèches gardent leur rôle habituel.

/** Zones de la fenêtre principale, dans l'ordre de lecture. Celles qui ne sont pas à l'écran sont sautées. */
export const ZONES: readonly string[] = [
  ".navrail",
  ".folder-pane",
  ".pane.message-list",
  ".pane.reading",
  ".pane.agenda-column",
  ".cal-sidebar",
  ".cal-main",
  ".pane.contacts-list",
  ".pane.contact-detail",
];

/** Dans une zone, l'élément qui reçoit le focus : sa sélection en cours, sinon son premier élément atteignable. */
const PREFERRED = [
  ".navrail-entry.active",
  ".folder-row.selected",
  ".list-scroll[role='listbox']",
  ".contact-row.selected",
  ".cal-today",
].join(", ");

const FOCUSABLE =
  "button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])";

/**
 * Rang de la zone d'arrivée. `current` vaut -1 quand le focus n'est dans
 * aucune zone : on entre alors par la première (ou la dernière avec Maj).
 */
export function nextZone(current: number, count: number, back: boolean): number {
  if (count <= 0) return -1;
  if (current < 0) return back ? count - 1 : 0;
  return (current + (back ? count - 1 : 1)) % count;
}

/** Vrai pour F6 seule ou avec Maj : ni Ctrl, ni Alt, ni Cmd. */
export function isZoneKey(e: Pick<KeyboardEvent, "key" | "ctrlKey" | "altKey" | "metaKey">): boolean {
  return e.key === "F6" && !e.ctrlKey && !e.altKey && !e.metaKey;
}

function visible(el: HTMLElement): boolean {
  return el.getClientRects().length > 0;
}

/** Porte le focus dans la zone suivante (ou précédente). Renvoie faux s'il n'y a nulle part où aller. */
export function focusNextZone(back: boolean, root: ParentNode = document): boolean {
  const zones = ZONES.flatMap((selector) => [...root.querySelectorAll<HTMLElement>(selector)]).filter(visible);
  const active = document.activeElement;
  const current = zones.findIndex((zone) => active !== null && zone.contains(active));
  // Une zone sans rien d'atteignable (volet de lecture vide) est sautée.
  for (let step = 0, at = current; step < zones.length; step++) {
    at = nextZone(at, zones.length, back);
    const zone = zones[at];
    // La sélection de la zone d'abord ; si elle ne prend pas le focus, son premier élément atteignable.
    const candidates = [
      ...[...zone.querySelectorAll<HTMLElement>(PREFERRED)].filter(visible).slice(0, 1),
      ...[...zone.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(visible).slice(0, 3),
    ];
    for (const target of candidates) {
      target.focus();
      if (document.activeElement === target) return true;
    }
  }
  return false;
}
