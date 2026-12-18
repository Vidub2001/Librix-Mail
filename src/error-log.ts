// Erreur montrée dans un avis : notée aussi au journal (0.8.1), pour qu'une
// erreur vue à l'écran se retrouve après coup. Le texte de l'erreur seul
// (le titre peut porter un nom de pièce jointe) ; à défaut, le titre.
import { api } from "./api";

export function logShownError(title: string, body?: string) {
  api.logUiError(body?.trim() ? body : title).catch(() => {});
}
