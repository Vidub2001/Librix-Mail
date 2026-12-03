// Signatures et modèles mis en forme nettoyés par la liste blanche du
// backend (lot SG, `sanitize.rs`, crate ammonia) : la même que pour les
// messages cités et les brouillons rouverts, au lieu d'un nettoyage propre à
// l'interface. Les images distantes sont ensuite retirées
// (`finishSignatureHtml`).
import { api } from "./api";
import { finishSignatureHtml } from "./settings";

/**
 * `html` nettoyé pour être gardé comme signature ou modèle, ou inséré dans un
 * message ; vide s'il ne reste ni texte ni image.
 */
export async function cleanSignature(html: string): Promise<string> {
  if (!html.trim()) return "";
  const { simple } = await api.bodyViews(html);
  return finishSignatureHtml(simple);
}
