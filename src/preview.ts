// Aperçu des pièces jointes (lot AP) : quels fichiers, et de quel type.
// Le backend revérifie tout (`attachments::check_preview`) : ceci ne sert
// qu'à proposer l'aperçu et à choisir l'affichage.

/** Extensions montrées en aperçu ; jamais de SVG (il peut porter du script). */
const PREVIEWABLE = new Set(["png", "jpg", "jpeg", "gif", "webp", "pdf"]);

/** La pièce jointe peut-elle s'ouvrir dans la fenêtre d'aperçu ? */
export function canPreview(name: string): boolean {
  const dot = name.lastIndexOf(".");
  return dot > 0 && PREVIEWABLE.has(name.slice(dot + 1).toLowerCase());
}

export type PreviewKind = "application/pdf" | "image/png" | "image/jpeg" | "image/gif" | "image/webp";

const starts = (bytes: Uint8Array, sig: number[], at = 0) =>
  bytes.length >= at + sig.length && sig.every((b, i) => bytes[at + i] === b);
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

/** Type reconnu aux premiers octets, comme le backend ; `null` sinon. */
export function previewKind(bytes: Uint8Array): PreviewKind | null {
  if (starts(bytes, ascii("%PDF"))) return "application/pdf";
  if (starts(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (starts(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (starts(bytes, ascii("GIF8"))) return "image/gif";
  if (starts(bytes, ascii("RIFF")) && starts(bytes, ascii("WEBP"), 8)) return "image/webp";
  return null;
}

/** Libellé de la fenêtre d'aperçu, le même que `windows::preview_label`. */
export function previewLabel(id: number, index: number): string {
  return `preview-${id}-${index}`;
}

/** Facteurs de zoom proposés, de 25 % à 400 %. */
export const ZOOM_STEPS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];

/** Zoom suivant (`+1`) ou précédent (`-1`) à partir de `scale`. */
export function nextZoom(scale: number, direction: 1 | -1): number {
  if (direction > 0) return ZOOM_STEPS.find((z) => z > scale + 0.001) ?? ZOOM_STEPS[ZOOM_STEPS.length - 1];
  return [...ZOOM_STEPS].reverse().find((z) => z < scale - 0.001) ?? ZOOM_STEPS[0];
}
