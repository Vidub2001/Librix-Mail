// Fenêtres indépendantes : lecture d'un message, rédaction.
// Dans Tauri : vraies fenêtres (WebviewWindow) et événements de l'application.
// Dans un navigateur (aperçu) : fenêtres surgissantes et BroadcastChannel.
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { api, runningInTauri } from "./api";
import { t } from "./i18n";
import { secureStore } from "./secure-store";
import type { ComposeInit } from "./compose";
import type { AttachmentInput, Draft, SendReport } from "./types";
import { previewLabel } from "./preview";

/** Ce qu'une fenêtre secondaire signale à la fenêtre principale. */
export type WindowEvent =
  | { type: "sent"; report: SendReport; accountId: string; answeredId: number | null }
  | { type: "moved"; ids: number[] }
  | { type: "flags"; ids: number[] }
  | { type: "draft" }
  /** Agenda changé dans la fenêtre d'un message (invitation, lot AG). */
  | { type: "pim" }
  /** La liste des messages programmés a changé (lot W2) : émis par le backend seul. */
  | { type: "scheduled"; sendAt?: number | null }
  /** Message confié au backend, envoyé en arrière-plan (lot E1). */
  | {
      type: "sending";
      accountId: string;
      /** Envoi retenu (lot W1) ; `until` : heure d'envoi réelle (ms Unix), à laquelle le décompte se cale (essai de BE1). */
      held?: { sendKey: string; delay: number; until?: number };
    }
  /** Envoi en arrière-plan échoué : émis par le backend seul, avec le message à rouvrir. */
  | {
      type: "sendFailed";
      error: string;
      accountId: string;
      draft: Draft;
      attachments: AttachmentInput[];
      answeredId: number | null;
      draftId: number | null;
      /** Fenêtre de rédaction d'où vient le message (sa copie de secours). */
      window: string;
    }
  /** Envoi différé après un échec passager (lot BE2) : émis par le backend seul. */
  | { type: "sendDeferred"; accountId: string; /** Heure du nouvel essai, en secondes Unix. */ retryAt: number; error: string }
  /** Envoi en échec définitif gardé par la boîte d'envoi (lot BE2) : à reprendre par `takeFailedSends`. */
  | { type: "outboxFailed" }
  /** Envoi annulé pendant son délai (lot W1) : émis par le backend seul, message rouvert sans erreur. */
  | {
      type: "sendCancelled";
      accountId: string;
      draft: Draft;
      attachments: AttachmentInput[];
      answeredId: number | null;
      draftId: number | null;
      window: string;
    };

/** Envoi échoué rendu à la rédaction (`sendFailed`, ou repris de la boîte d'envoi, lot BE2). */
export type FailedSend = Extract<WindowEvent, { type: "sendFailed" }>;

const EVENT = "librix://changed";
const channel = !runningInTauri && "BroadcastChannel" in window ? new BroadcastChannel("librix") : null;

/**
 * Prévient la fenêtre principale. Dans Tauri, par le backend, qui vérifie la
 * forme de l'événement : les fenêtres secondaires ne peuvent pas en émettre
 * elles-mêmes (lot 9c).
 */
export async function notifyMain(event: WindowEvent): Promise<void> {
  if (runningInTauri) await api.notifyMain(event).catch(() => {});
  else channel?.postMessage(event);
}

/** Réglages que la fenêtre principale confie aux fenêtres qu'elle ouvre. */
const SHARED_KEYS = ["librix.general", "librix.mail", "librix.theme", "librix.themeName"];

function settingsSnapshot(): string {
  const out: Record<string, string> = {};
  try {
    for (const key of SHARED_KEYS) {
      const value = secureStore.getItem(key);
      if (value !== null) out[key] = value;
    }
  } catch {
    // stockage indisponible : la fenêtre s'ouvrira avec les réglages par défaut
  }
  return JSON.stringify(out);
}

/**
 * Fenêtre secondaire, avant d'afficher quoi que ce soit : reprend les
 * réglages et le brouillon de départ confiés par la fenêtre qui l'a ouverte.
 * Elle a son propre stockage, séparé de celui de la fenêtre principale.
 */
export async function bootstrapSecondaryWindow(params: URLSearchParams): Promise<void> {
  if (!runningInTauri) return;
  const boot = await api.windowBootstrap();
  try {
    const settings = JSON.parse(boot.settings || "{}") as Record<string, unknown>;
    for (const key of SHARED_KEYS) {
      const value = settings[key];
      // Signatures (cache chiffré, audit S8) : en mémoire seulement dans cette fenêtre.
      if (typeof value === "string") secureStore.prime(key, value);
    }
    const key = params.get("key");
    // Gardé en mémoire, jamais dans le stockage de la fenêtre (sur le disque) :
    // le texte cité d'un message chiffré y serait en clair (audit S20), et de
    // grosses pièces jointes le dépasseraient (audit B18).
    if (key && boot.init) bootInits.set(key, boot.init);
  } catch {
    // réglages illisibles : ceux par défaut
  }
}

export function onWindowEvent(handler: (event: WindowEvent) => void): () => void {
  if (runningInTauri) {
    const unlisten = listen<WindowEvent>(EVENT, (e) => handler(e.payload));
    return () => {
      unlisten.then((f) => f(), () => {});
    };
  }
  const onMessage = (e: MessageEvent<WindowEvent>) => handler(e.data);
  channel?.addEventListener("message", onMessage);
  return () => channel?.removeEventListener("message", onMessage);
}

async function open(
  label: string,
  query: string,
  title: string,
  width: number,
  height: number,
  sources: number[] = [],
  init: string | null = null,
  page = "index.html",
) {
  const url = `${page}?${query}`;
  if (!runningInTauri) {
    window.open(page === "index.html" ? `/?${query}` : `/${page}?${query}`, label, `popup,width=${width},height=${height}`);
    return;
  }
  // Stockage séparé : réglages et brouillon de départ passent par le backend.
  await api.openWindow(label, url, title, width, height, sources, init, settingsSnapshot());
}

/** Ouvre (ou ramène au premier plan) la fenêtre d'un message. */
export function openMessageWindow(id: number, subject: string): Promise<void> {
  return open(`message-${id}`, `view=message&id=${id}`, subject || t("Message"), 980, 760);
}

/**
 * Ouvre (ou ramène au premier plan) l'aperçu d'une image ou d'un PDF joints
 * (lot AP). Le backend n'accepte cette fenêtre que pour la fenêtre principale
 * et la fenêtre du même message ; elle ne lit que cette pièce jointe.
 */
export function openPreviewWindow(id: number, index: number, name: string): Promise<void> {
  return open(previewLabel(id, index), `id=${id}&index=${index}`, name || t("Aperçu"), 960, 860, [], null, "preview.html");
}

/**
 * Ouvre une fenêtre de rédaction ; le brouillon de départ passe par le
 * backend (stockage local dans l'aperçu navigateur).
 */
export function openComposeWindow(init: ComposeInit): Promise<void> {
  const key = `${Date.now()}-${init.key}`;
  if (!runningInTauri) {
    try {
      localStorage.setItem(`librix.compose.${key}`, JSON.stringify(init));
    } catch {
      // stockage indisponible : la fenêtre s'ouvrira avec un message vide
    }
  }
  const title =
    init.mode === "new" ? t("Nouveau message") : init.subject ? init.subject : t("Répondre");
  // Seuls les messages transférés peuvent fournir des pièces jointes à cette
  // fenêtre : le backend refuse les autres (relecture du 10 novembre 2026).
  const sources = [...new Set(init.attachments.flatMap((a) => (a.messageId == null ? [] : [a.messageId])))];
  return open(
    `compose-${key.replace(/[^a-zA-Z0-9-]/g, "")}`,
    `view=compose&key=${encodeURIComponent(key)}`,
    title,
    1060,
    800,
    sources,
    JSON.stringify(init),
  );
}

/** Reprend un brouillon enregistré dans sa propre fenêtre de rédaction. */
export function openDraftWindow(id: number, subject: string): Promise<void> {
  return open(`compose-draft-${id}`, `view=compose&draft=${id}`, subject || t("Brouillon"), 1060, 800);
}

/**
 * Avant la fermeture de cette fenêtre (bouton ✕ du système) : `handler` est
 * attendu (ex. enregistrer le brouillon), puis la fenêtre se ferme.
 */
export function onCloseRequested(handler: () => Promise<boolean | void>): () => void {
  if (!runningInTauri) return () => {};
  // `false` : la fenêtre reste ouverte (contenu impossible à enregistrer).
  const unlisten = getCurrentWebviewWindow().onCloseRequested(async (event) => {
    if ((await handler()) === false) event.preventDefault();
  });
  return () => {
    unlisten.then((f) => f(), () => {});
  };
}

/** Brouillon transmis à cette fenêtre de rédaction (lu une seule fois). */
/** Brouillons déjà repris par cette fenêtre (voir `takeComposeInit`). */
const taken = new Map<string, ComposeInit | null>();
/** Brouillon de départ reçu du backend par `bootstrapSecondaryWindow` (JSON). */
const bootInits = new Map<string, string>();

/**
 * Reprend le brouillon confié par la fenêtre qui a ouvert celle-ci, et le
 * retire du stockage. Peut être appelé plusieurs fois pour la même clé : en
 * mode développement, React (StrictMode) exécute deux fois l'initialisation,
 * et le second appel trouvait le stockage déjà vidé — la réponse s'ouvrait
 * alors comme un message vide, sans destinataire ni citation.
 */
export function takeComposeInit(key: string): ComposeInit | null {
  if (taken.has(key)) return taken.get(key) ?? null;
  let init: ComposeInit | null = null;
  try {
    // Application : en mémoire ; aperçu navigateur : stockage local (`openComposeWindow`).
    let raw = bootInits.get(key) ?? null;
    bootInits.delete(key);
    if (raw === null) {
      raw = localStorage.getItem(`librix.compose.${key}`);
      localStorage.removeItem(`librix.compose.${key}`);
    }
    init = raw ? (JSON.parse(raw) as ComposeInit) : null;
  } catch {
    init = null;
  }
  taken.set(key, init);
  return init;
}

export async function closeThisWindow(): Promise<void> {
  if (runningInTauri) await getCurrentWebviewWindow().close();
  else window.close();
}

export async function setThisWindowTitle(title: string): Promise<void> {
  if (runningInTauri) await getCurrentWebviewWindow().setTitle(title).catch(() => {});
  else document.title = title;
}

/**
 * Clic sur un lien réécrit du corps d'un message (lot 4b) : le backend le
 * renvoie à la fenêtre d'où il vient (`windows.rs`, événement `librix-link`).
 */
export function onLinkRequest(handler: (url: string) => void): () => void {
  if (!runningInTauri) return () => {};
  const unlisten = getCurrentWebviewWindow().listen<string>("librix-link", (e) => handler(e.payload));
  return () => {
    unlisten.then((f) => f(), () => {});
  };
}
