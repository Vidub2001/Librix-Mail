// Parcours des liens d'un message au clavier (lot IF2d) : d'un lien au suivant
// ou au précédent, sans souris. Le lien reçoit le focus dans le cadre du
// message ; Entrée l'ouvre alors comme un clic, par le même chemin (lien
// réécrit par src/links.ts, demande de fenêtre traitée par le backend).

/** Liens du corps d'un message, dans l'ordre du texte ; les liens désactivés (sans adresse) n'en sont pas. */
export function messageLinks(doc: Document): HTMLElement[] {
  return Array.from(doc.querySelectorAll<HTMLElement>("a[href], area[href]"));
}

/**
 * Rang du lien à atteindre : le suivant ou le précédent de `current`, en
 * boucle ; sans lien en cours (-1), le premier, ou le dernier en reculant.
 */
export function nextLinkIndex(count: number, current: number, backwards: boolean): number {
  if (count <= 0) return -1;
  if (current < 0 || current >= count) return backwards ? count - 1 : 0;
  return (current + (backwards ? count - 1 : 1)) % count;
}

/** Adresse réelle d'un lien réécrit : son infobulle (voir `rewriteLink`). */
export function linkAddress(link: Element): string {
  return link.getAttribute("title") ?? link.getAttribute("href") ?? "";
}

/** Règle ajoutée au cadre du message : le lien en cours est encadré. */
export const LINK_FOCUS_STYLE = "a:focus, area:focus { outline: 2px solid; outline-offset: 2px; }";
