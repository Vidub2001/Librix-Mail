import { Children, cloneElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { inPlatformOrder } from "../platform";

/**
 * Boutons d'un dialogue ou d'une question, dans l'ordre du système
 * (docs/CHARTE.md). Les écrire de l'action principale au bouton sans danger :
 * « Supprimer » puis « Annuler ». Sous Windows ils s'affichent dans cet ordre,
 * sous Linux et macOS dans l'ordre inverse. L'ordre de tabulation suit
 * l'ordre affiché. Le dernier écrit, le bouton sans danger, est marqué
 * `data-safe-action` : dans un dialogue, c'est lui qui reçoit le focus quand
 * aucun champ ne le prend (src/dialog-focus.ts).
 */
export function ActionButtons({ children }: { children: ReactNode }) {
  const buttons = Children.toArray(children);
  const last = buttons.length - 1;
  const safe = buttons[last];
  if (buttons.length > 1 && isValidElement(safe)) {
    buttons[last] = cloneElement(safe as ReactElement<Record<string, unknown>>, { "data-safe-action": "" });
  }
  return <>{inPlatformOrder(buttons)}</>;
}
