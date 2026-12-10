// Fenêtre d'aperçu d'une pièce jointe (lot AP) : page à part (`preview.html`),
// qui ne charge ni l'interface principale ni Fluent UI. pdf.js n'est chargé
// que pour un PDF. Pas de réseau : la politique de sécurité de l'application
// n'autorise que les échanges avec le backend.
import React from "react";
import ReactDOM from "react-dom/client";
import "./preview.css";
import { runningInTauri } from "./api";
import { lang } from "./i18n";
import { themeName } from "./theme-names";
import { bootstrapSecondaryWindow } from "./windows";

const params = new URLSearchParams(window.location.search);
const id = Number(params.get("id"));
const index = Number(params.get("index"));
const root = ReactDOM.createRoot(document.getElementById("root") as HTMLElement);

/** Thème choisi dans les Paramètres (confié à l'ouverture), sinon celui du système. */
function applyTheme() {
  let mode: string | null = null;
  try {
    mode = localStorage.getItem("librix.theme");
  } catch {
    // stockage indisponible : thème du système
  }
  const dark = mode === "dark" || (mode !== "light" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  // Classique, Graphite ou Brume (lot IFT).
  document.documentElement.dataset.lxTheme = themeName();
}

const start = () => {
  document.documentElement.lang = lang();
  applyTheme();
  void import("./PreviewApp").then(({ default: PreviewApp }) =>
    root.render(
      <React.StrictMode>
        <PreviewApp id={id} index={index} />
      </React.StrictMode>,
    ),
  );
};

// Réglages (langue, thème) confiés par la fenêtre qui a ouvert l'aperçu.
// `start` ne rejette pas : la promesse est volontairement laissée sans suite.
void (runningInTauri ? bootstrapSecondaryWindow(params).catch(() => {}) : Promise.resolve()).finally(start);
