// Flèches dans une liste d'éléments atteignables (lot IF2) : un seul arrêt de
// tabulation pour la liste, puis ↑ ↓ Début Fin pour s'y déplacer.

/** Rang d'arrivée pour une touche, ou null si la touche ne déplace pas. Pas de boucle : la liste s'arrête à ses bouts. */
export function arrowTarget(key: string, at: number, count: number): number | null {
  if (count <= 0) return null;
  switch (key) {
    case "ArrowDown":
      return Math.min(count - 1, at + 1);
    case "ArrowUp":
      return Math.max(0, at < 0 ? 0 : at - 1);
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}

/**
 * Déplace le focus parmi les éléments `selector` du conteneur, d'après la
 * touche pressée. Renvoie vrai si la touche a été prise en compte.
 */
export function moveFocus(container: HTMLElement, selector: string, key: string): boolean {
  const items = [...container.querySelectorAll<HTMLElement>(selector)];
  const to = arrowTarget(key, items.indexOf(document.activeElement as HTMLElement), items.length);
  if (to === null) return false;
  items[to].focus();
  items[to].scrollIntoView({ block: "nearest" });
  return true;
}
