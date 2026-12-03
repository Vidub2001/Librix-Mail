// Visionneuse PDF de la fenêtre d'aperçu (lot AP) : pdf.js (Mozilla,
// Apache-2.0, version épinglée dans package.json), chargé seulement ici.
//
// Garde-fous :
// - pas d'`eval` : pdf.js 6 n'en utilise plus (l'option `isEvalSupported` a
//   disparu, la CSP `script-src 'self'` l'interdirait de toute façon) ; pas de
//   formulaires XFA ;
// - aucun script du document : le module de scripts de pdf.js n'est pas chargé
//   (pas de `scriptingManager`), et l'éditeur d'annotations est coupé ;
// - pas de réseau : les octets viennent du backend, et la politique de
//   sécurité de l'application n'autorise que les échanges avec lui (polices
//   standard et tables CMap de pdf.js non téléchargées : polices du système) ;
// - liens du document ouverts en `target="_blank"` : le backend les envoie au
//   navigateur (`http`, `https`) ou les ignore, comme ceux des messages.
import { AnnotationEditorType, AnnotationMode, GlobalWorkerOptions, getDocument } from "pdfjs-dist";
import { EventBus, LinkTarget, PDFLinkService, PDFViewer } from "pdfjs-dist/web/pdf_viewer.mjs";
import "pdfjs-dist/web/pdf_viewer.css";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

GlobalWorkerOptions.workerSrc = workerUrl;

export type PdfState = { page: number; pages: number; scale: number };

/**
 * Traductions de pdf.js (libellés d'accessibilité des pages) : sans elles,
 * pdf.js irait chercher ses fichiers de langue, ce que la politique de
 * sécurité refuse. Les quelques libellés gardent leur texte de repli.
 */
const noL10n = {
  getLanguage: () => document.documentElement.lang || "fr",
  getDirection: () => "ltr",
  get: async (_ids: unknown, _args?: unknown, fallback?: string) => fallback ?? "",
  translate: async () => {},
  translateOnce: async () => {},
  pause: () => {},
  resume: () => {},
  destroy: async () => {},
};

export type PdfView = {
  goTo(page: number): void;
  setScale(scale: number): void;
  fitWidth(): void;
  close(): Promise<void>;
};

/**
 * Affiche le PDF `data` dans `container` (en position absolue) et sa liste de
 * pages `pages` ; `onState` suit la page courante et le zoom.
 */
export async function showPdf(
  container: HTMLDivElement,
  pages: HTMLDivElement,
  data: Uint8Array,
  onState: (state: PdfState) => void,
): Promise<PdfView> {
  const eventBus = new EventBus();
  const linkService = new PDFLinkService({ eventBus, externalLinkTarget: LinkTarget.BLANK, externalLinkRel: "noopener noreferrer nofollow" });
  const viewer = new PDFViewer({
    container,
    viewer: pages,
    eventBus,
    linkService,
    annotationMode: AnnotationMode.ENABLE,
    annotationEditorMode: AnnotationEditorType.DISABLE,
    l10n: noL10n as unknown as ConstructorParameters<typeof PDFViewer>[0]["l10n"],
  });
  linkService.setViewer(viewer);
  const report = () => onState({ page: viewer.currentPageNumber, pages: viewer.pagesCount, scale: viewer.currentScale });
  eventBus.on("pagesinit", () => {
    viewer.currentScaleValue = "page-width";
    report();
  });
  eventBus.on("pagechanging", report);
  eventBus.on("scalechanging", report);

  const task = getDocument({ data, enableXfa: false, useSystemFonts: true });
  try {
    const pdf = await task.promise;
    viewer.setDocument(pdf);
    linkService.setDocument(pdf, null);
  } catch (e) {
    await task.destroy();
    throw e;
  }
  return {
    goTo: (page) => {
      viewer.currentPageNumber = page;
    },
    setScale: (scale) => {
      viewer.currentScale = scale;
    },
    fitWidth: () => {
      viewer.currentScaleValue = "page-width";
    },
    close: () => task.destroy(),
  };
}
