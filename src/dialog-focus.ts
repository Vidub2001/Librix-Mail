// Focus initial des dialogues (lot IF2, docs/CHARTE.md). La bibliothèque donne
// le focus au premier élément du dialogue : c'est souvent le bon (le champ d'un
// petit formulaire, le bouton sans danger sous Linux), mais pas toujours :
//  - un bouton « Fermer » placé dans le titre passe avant le premier champ ;
//  - sous Windows, l'action vient en premier (« Supprimer » avant « Annuler ») :
//    Entrée lancerait l'action dangereuse.
// Ce module corrige ces deux cas, une fois le dialogue affiché :
//  - l'élément marqué `data-initial-focus` reçoit le focus ;
//  - sinon, si le focus est tombé sur un bouton d'action, il va au bouton sans
//    danger, marqué `data-safe-action` par `ActionButtons`.

const DIALOG = "[role='dialog'], [role='alertdialog']";

/** Élément qui doit avoir le focus à l'ouverture du dialogue ; `null` : celui choisi par la bibliothèque convient. */
export function initialFocusTarget(dialog: Element, active: Element | null): HTMLElement | null {
  const wanted = dialog.querySelector<HTMLElement>("[data-initial-focus]:not(:disabled)");
  if (wanted) return wanted === active ? null : wanted;
  const safe = dialog.querySelector<HTMLElement>("[data-safe-action]:not(:disabled)");
  if (!safe || safe === active || !active || !dialog.contains(active)) return null;
  // Le focus est sur un autre bouton du même groupe d'actions : le bouton sans danger le prend.
  return safe.parentElement?.contains(active) ? safe : null;
}

/** Surveille l'ouverture des dialogues de cette fenêtre. À appeler une fois, au démarrage. */
export function watchDialogFocus(): void {
  const seen = new WeakSet<Element>();
  const settle = (dialog: Element) => {
    if (seen.has(dialog)) return;
    seen.add(dialog);
    // Après le focus posé par la bibliothèque à l'affichage du dialogue.
    window.setTimeout(() => {
      if (!dialog.isConnected) return;
      initialFocusTarget(dialog, document.activeElement)?.focus();
    }, 60);
  };
  new MutationObserver((records) => {
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (!(node instanceof Element)) continue;
        if (node.matches(DIALOG)) settle(node);
        for (const inner of node.querySelectorAll(DIALOG)) settle(inner);
      }
    }
  }).observe(document.body, { childList: true, subtree: true });
}
