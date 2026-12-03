// Aperçu d'une image ou d'un PDF joints (lot AP). Les octets viennent du
// backend, qui ne les donne qu'à cette fenêtre et après avoir vérifié le type
// (`attachments::check_preview`). Image : affichée depuis une adresse `blob:`.
// PDF : pdf.js, sans script du document ni réseau (`pdf-view.ts`).
import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import { t } from "./i18n";
import { nextZoom, previewKind, type PreviewKind } from "./preview";
import { closeThisWindow } from "./windows";
import type { PdfState, PdfView } from "./pdf-view";

type Loaded = { kind: PreviewKind; buffer: ArrayBuffer };

export default function PreviewApp({ id, index }: { id: number; index: number }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    api.previewAttachment(id, index).then(
      (buffer) => {
        if (!live) return;
        const kind = previewKind(new Uint8Array(buffer));
        if (kind) setLoaded({ kind, buffer });
        else setError(t("Ce fichier ne peut pas être affiché en aperçu."));
      },
      (e) => live && setError(String(e)),
    );
    return () => {
      live = false;
    };
  }, [id, index]);

  // Échap ferme l'aperçu.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") void closeThisWindow();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (error) {
    return (
      <div className="preview-message" role="alert">
        {t("Aperçu impossible : {error}", { error })}
      </div>
    );
  }
  if (!loaded) return <div className="preview-message">{t("Chargement de l'aperçu…")}</div>;
  return loaded.kind === "application/pdf" ? (
    <PdfPreview buffer={loaded.buffer} onError={setError} />
  ) : (
    <ImagePreview kind={loaded.kind} buffer={loaded.buffer} />
  );
}

function CloseButton() {
  return (
    <button type="button" onClick={() => void closeThisWindow()}>
      {t("Fermer")}
    </button>
  );
}

function ImagePreview({ kind, buffer }: { kind: PreviewKind; buffer: ArrayBuffer }) {
  const [url, setUrl] = useState("");
  /** Taille réelle (avec défilement) plutôt qu'ajustée à la fenêtre. */
  const [actual, setActual] = useState(false);
  useEffect(() => {
    const u = URL.createObjectURL(new Blob([buffer], { type: kind }));
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [kind, buffer]);
  return (
    <>
      <div className="preview-toolbar" role="toolbar" aria-label={t("Aperçu")}>
        <button type="button" aria-pressed={!actual} onClick={() => setActual(false)}>
          {t("Ajuster à la fenêtre")}
        </button>
        <button type="button" aria-pressed={actual} onClick={() => setActual(true)}>
          {t("Taille réelle")}
        </button>
        <span className="preview-spacer" />
        <CloseButton />
      </div>
      <div className={actual ? "preview-body preview-image actual" : "preview-body preview-image"}>
        {url && <img src={url} alt={t("Image jointe")} onClick={() => setActual((a) => !a)} />}
      </div>
    </>
  );
}

function PdfPreview({ buffer, onError }: { buffer: ArrayBuffer; onError: (e: string) => void }) {
  const container = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const view = useRef<PdfView | null>(null);
  const [state, setState] = useState<PdfState>({ page: 1, pages: 0, scale: 1 });

  useEffect(() => {
    const box = container.current;
    const pages = inner.current;
    if (!box || !pages) return;
    let live = true;
    let opened: PdfView | null = null;
    // Copie des octets : pdf.js les confie à son processus de calcul (worker),
    // et React relance cet effet une seconde fois en développement.
    import("./pdf-view")
      .then(({ showPdf }) => showPdf(box, pages, new Uint8Array(buffer.slice(0)), (s) => live && setState(s)))
      .then(
        (v) => {
          opened = v;
          if (live) view.current = v;
          else void v.close();
        },
        (e) => live && onError(String(e)),
      );
    return () => {
      live = false;
      view.current = null;
      void opened?.close();
    };
  }, [buffer, onError]);

  const ready = state.pages > 0;
  return (
    <>
      <div className="preview-toolbar" role="toolbar" aria-label={t("Aperçu")}>
        <button type="button" aria-label={t("Page précédente")} title={t("Page précédente")} disabled={!ready || state.page <= 1} onClick={() => view.current?.goTo(state.page - 1)}>
          ‹
        </button>
        <span className="preview-pages" aria-live="polite">
          {ready ? t("Page {n} sur {total}", { n: state.page, total: state.pages }) : ""}
        </span>
        <button type="button" aria-label={t("Page suivante")} title={t("Page suivante")} disabled={!ready || state.page >= state.pages} onClick={() => view.current?.goTo(state.page + 1)}>
          ›
        </button>
        <span className="preview-separator" />
        <button type="button" aria-label={t("Zoom arrière")} title={t("Zoom arrière")} disabled={!ready} onClick={() => view.current?.setScale(nextZoom(state.scale, -1))}>
          −
        </button>
        <span className="preview-zoom">{ready ? `${Math.round(state.scale * 100)} %` : ""}</span>
        <button type="button" aria-label={t("Zoom avant")} title={t("Zoom avant")} disabled={!ready} onClick={() => view.current?.setScale(nextZoom(state.scale, 1))}>
          +
        </button>
        <button type="button" disabled={!ready} onClick={() => view.current?.fitWidth()}>
          {t("Pleine largeur")}
        </button>
        <span className="preview-spacer" />
        <CloseButton />
      </div>
      {/* pdf.js exige un conteneur en position absolue (preview.css). */}
      <div ref={container} className="preview-body preview-pdf">
        <div ref={inner} className="pdfViewer" />
      </div>
    </>
  );
}
