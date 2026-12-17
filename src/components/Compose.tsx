import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Input,
  Menu,
  MenuDivider,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  MessageBar,
  MessageBarBody,
  Select,
  ToggleButton,
} from "@fluentui/react-components";
import { LibrixSpinner } from "./LibrixSpinner";
import { formatTime, loadGeneral } from "../general";
import { Icon } from "../icons";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, runningInTauri } from "../api";
import { t } from "../i18n";
import { encryptionCheck, parseAddresses, secureFlags, type ComposeAttachment, type ComposeInit } from "../compose";
import { fileSize, longDate } from "../format";
import { parseSendLater, sendLaterChoices, toLocalInput } from "../schedule";
import { randomId, trimEndOf } from "../text";
import type { Account, AttachmentInput, Draft, SigningAccount } from "../types";
import { FileTypeIcon } from "./FileTypeIcon";
import { FollowUpDialog, FollowUpMenuList } from "./FollowUp";
import { FormatToolbar } from "./FormatToolbar";
import { useTextEmojis } from "./useTextEmojis";
import { parseHtml, setHtml } from "../safe-html";
import { cleanSignature } from "../signature-html";
import { AddressInput } from "./AddressInput";
import { notifyMain, onCloseRequested } from "../windows";
import { clearBackup, writeBackup } from "../drafts";
import {
  accountSignatures,
  attachmentMention,
  loadSettings,
  ownText,
  plainSignatureContent,
  plainSignatureText,
  signatureContent,
  signatureFilled,
  signatureMark,
  templatesFor,
  withPlainSignature,
} from "../settings";
import { ActionButtons } from "./ActionButtons";

/** Limite d'envoi, identique à celle du backend. */
const MAX_TOTAL = 25 * 1024 * 1024;

let fileCounter = 0;

/** Format de rédaction par défaut (Paramètres › Général). */
function loadPlain(): boolean {
  return loadGeneral().composeFormat === "text";
}

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** HTML → texte, tel que le navigateur le rend (sauts de ligne compris). */
/**
 * Texte brut : chaque ligne d'un bloc cité est précédée de « > » (« >> » pour
 * une citation dans une citation). `root` doit être dans le document.
 */
function prefixQuotes(root: HTMLElement) {
  [...root.querySelectorAll("blockquote")].reverse().forEach((q) => {
    const lines = trimEndOf(q.innerText, "\n").split("\n");
    const block = document.createElement("div");
    block.innerText = lines.map((l) => (l.startsWith(">") ? `>${l}` : `> ${l}`)).join("\n");
    q.replaceWith(block);
  });
}

function htmlToPlain(html: string): string {
  const div = document.createElement("div");
  setHtml(div, html);
  div.style.position = "fixed";
  div.style.left = "-10000px";
  document.body.appendChild(div);
  prefixQuotes(div);
  const text = div.innerText;
  div.remove();
  return text;
}

/** Texte brut → HTML équivalent (une ligne par bloc). */
function textToHtml(text: string): string {
  return text
    .split("\n")
    .map((line) => `<div>${line ? escapeHtml(line) : "<br>"}</div>`)
    .join("");
}

/** Contenu d'un fichier en base64 (sans l'en-tête `data:…;base64,`). */
function readBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result);
      resolve(url.slice(url.indexOf(",") + 1));
    };
    reader.onerror = () => reject(reader.error ?? new Error(t("Lecture du fichier impossible.")));
    reader.readAsDataURL(file);
  });
}

/** Délai sans modification avant l'enregistrement automatique du brouillon. */
const AUTOSAVE_MS = 5000;

const isNetworkError = (message: string) =>
  /» introuvable|” not found|” no encontrado|connexion à .* impossible|could not connect|no se puede conectar|connexion fermée|connection closed|conexión cerrada|unreachable|timed out|délai|network|error de red|résolution|failed to lookup|erreur réseau/i.test(
    message,
  );

const time = () => formatTime(new Date());

interface Props {
  init: ComposeInit;
  accounts: Account[];
  /** Rejette avec le message d'erreur si l'envoi échoue (le brouillon reste ouvert). */
  onSend: (
    accountId: string,
    draft: Draft,
    answeredId: number | null,
    attachments: AttachmentInput[],
    draftId: number | null,
  ) => Promise<void>;
  /** « Abandonner » : `draftId` est le brouillon enregistré à supprimer, s'il existe. */
  onDiscard: (draftId: number | null) => void;
  /** Envoyer plus tard (lot W2) : programme le message pour `sendAt` (secondes Unix). */
  onSchedule?: (
    accountId: string,
    draft: Draft,
    answeredId: number | null,
    attachments: AttachmentInput[],
    draftId: number | null,
    sendAt: number,
  ) => Promise<void>;
}

const TITLES: Record<ComposeInit["mode"], string> = {
  new: t("Nouveau message"),
  reply: t("Répondre"),
  replyAll: t("Répondre à tous"),
  forward: t("Transférer"),
  draft: t("Brouillon"),
};

export function Compose({ init, accounts, onSend, onDiscard, onSchedule }: Props) {
  const [accountId, setAccountId] = useState(init.accountId || accounts[0]?.id || "");
  const [to, setTo] = useState(init.to);
  const [cc, setCc] = useState(init.cc);
  const [bcc, setBcc] = useState(init.bcc ?? "");
  const [showCc, setShowCc] = useState(init.cc !== "");
  const [showBcc, setShowBcc] = useState((init.bcc ?? "") !== "");
  const [subject, setSubject] = useState(init.subject);
  /** Champ de l'objet : une émoticône peut y être insérée (lot EM1). */
  const subjectInput = useRef<HTMLInputElement>(null);
  const [sending, setSending] = useState(false);
  /** Envoi déjà lancé, vu tout de suite (le drapeau `sending` ne l'est qu'au rendu suivant). */
  const sendingNow = useRef(false);
  const [error, setError] = useState<string | null>(init.error ?? null);
  const [files, setFiles] = useState<ComposeAttachment[]>(init.attachments);
  const [dropping, setDropping] = useState(false);
  const [plain, setPlain] = useState(() => init.plainText ?? loadPlain());
  /** Comptes qui ont un certificat de signature S/MIME (lot D2). */
  const [signers, setSigners] = useState<SigningAccount[]>([]);
  /** Liste des certificats reçue du backend (ou sa lecture échouée). */
  const [signersLoaded, setSignersLoaded] = useState(false);
  /** « Signer » enfoncé : le message part signé en S/MIME. */
  const [sign, setSign] = useState(false);
  /** « Chiffrer » enfoncé (lot D3b), et destinataires sans certificat connu. */
  const [encrypt, setEncrypt] = useState(init.encrypt ?? false);
  /** Accusé de lecture demandé (lot AR). */
  const [readReceipt, setReadReceipt] = useState(false);
  /** Relance (lot RL) : prévenir si pas de réponse à cette heure. */
  const [followUp, setFollowUp] = useState<number | null>(init.followUp ?? null);
  const [choosingFollowUp, setChoosingFollowUp] = useState(false);
  const [unencryptable, setUnencryptable] = useState<string[]>([]);
  /** Destinataires dont le certificat vient d'une autorité inconnue (lot D4). */
  const [unverified, setUnverified] = useState<string[]>([]);
  const canSign = signers.some((s) => s.accountId === accountId && s.state === "ready");
  const certificateUnreadable = signers.some((s) => s.accountId === accountId && s.state === "unreadable");
  /** « Chiffrer » désactivé par l'utilisateur : un brouillon chiffré peut être remplacé en clair. */
  const [allowPlain, setAllowPlain] = useState(false);
  /** Chiffrement demandé mais impossible avec ce compte (audit S4). */
  const encryption = encryptionCheck(encrypt, canSign, signersLoaded);
  const encryptionRef = useRef(encryption);
  encryptionRef.current = encryption;
  const allowPlainRef = useRef(allowPlain);
  allowPlainRef.current = allowPlain;
  const unavailableText = certificateUnreadable
    ? t("Ce message doit partir chiffré, mais le certificat de ce compte est illisible. Réimportez-le dans Paramètres › Sécurité, ou désactivez « Chiffrer » pour l'envoyer en clair.")
    : t("Ce message doit partir chiffré, mais le certificat de ce compte n'est pas disponible. Choisissez un compte qui a un certificat, ou désactivez « Chiffrer » pour l'envoyer en clair.");
  const unavailableRef = useRef(unavailableText);
  unavailableRef.current = unavailableText;
  /** État de l'enregistrement automatique, affiché en haut à droite. */
  const [status, setStatus] = useState<string | null>(null);
  /** Nombre de modifications : relance le minuteur d'enregistrement automatique. */
  const [changes, setChanges] = useState(0);
  /**
   * Empreinte du contenu tel qu'il a été ouvert, puis tel qu'il a été
   * enregistré : on n'enregistre que si le contenu en diffère. Ouvrir une
   * réponse, un transfert ou un nouveau message puis le fermer sans rien
   * changer ne crée donc pas de brouillon.
   */
  const reference = useRef<string | null>(null);
  /** L'utilisateur a agi dans la fenêtre (clavier, souris, collage, dépôt). */
  const userActed = useRef(false);
  const draftId = useRef<number | null>(init.draftId ?? null);
  const saving = useRef<Promise<void> | null>(null);
  /** Envoyé ou abandonné : plus rien à enregistrer. */
  const closed = useRef(false);
  const touched = useCallback(() => setChanges((n) => n + 1), []);
  /** Clé de la copie de secours, propre à cette fenêtre de rédaction. */
  const backupKey = useRef(`${Date.now()}-${randomId(8)}`);
  /** Clé d'envoi de cette fenêtre (relecture complète n° 9). */
  const sendKey = useRef(randomId());
  const editor = useRef<HTMLDivElement>(null);
  // `:)` devient 🙂 à la saisie dans le corps (lot EM2).
  useTextEmojis(editor);
  const toInput = useRef<HTMLInputElement>(null);
  const filePicker = useRef<HTMLInputElement>(null);
  const total = files.reduce((n, f) => n + f.size, 0);

  const addFiles = async (list: FileList | File[]) => {
    const picked = [...list].filter((f) => f.size > 0 || f.type !== "");
    if (picked.length === 0) return;
    try {
      const added = await Promise.all(
        picked.map(async (f) => ({
          key: `f${++fileCounter}`,
          name: f.name,
          contentType: f.type || "application/octet-stream",
          size: f.size,
          data: await readBase64(f),
        })),
      );
      setFiles((current) => [...current, ...added]);
      setError(null);
    } catch (e) {
      setError(t("Lecture du fichier impossible : {error}", { error: String(e) }));
    }
  };

  const hasFiles = (e: React.DragEvent) => [...e.dataTransfer.types].includes("Files");

  // Contenu initial posé une seule fois : l'éditeur gère ensuite son propre DOM.
  useEffect(() => {
    if (editor.current) {
      // En texte brut, la signature en texte simple du compte (lot T).
      if (plain) editor.current.innerText = htmlToPlain(withPlainSignature(init.html, accountId));
      else setHtml(editor.current, init.html);
    }
    if (init.mode === "new" || init.mode === "forward") toInput.current?.focus();
    else placeCaretAtStart();
  }, [init]);

  const placeCaretAtStart = () => {
    const el = editor.current;
    if (!el) return;
    el.focus();
    const range = document.createRange();
    range.setStart(el, 0);
    range.collapse(true);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
  };

  /** Bascule texte ↔ HTML : le contenu est converti (la mise en forme est perdue en texte). */
  const switchFormat = (toPlain: boolean) => {
    const el = editor.current;
    if (toPlain === plain || !el) return;
    if (toPlain) {
      // Signature mise en forme remplacée par celle en texte simple (lot T).
      const block = el.querySelector("[data-signature]");
      if (block) setHtml(block, plainSignatureContent(accountId, block.getAttribute("data-signature")));
      prefixQuotes(el);
      // Relu puis réécrit en texte : le HTML (mise en forme, citations déjà
      // préfixées de « > ») devient du texte brut.
      const plainText = el.innerText;
      el.innerText = plainText;
    }
    else setHtml(el, textToHtml(el.innerText));
    setPlain(toPlain);
    // Curseur en fin de texte.
    el.focus();
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
  };

  /** Le message tel qu'il est saisi. */
  const collect = (): { draft: Draft; attachments: AttachmentInput[] } | null => {
    const account = accounts.find((a) => a.id === accountId);
    if (!account) return null;
    const draft: Draft = {
      fromName: "",
      fromEmail: account.email,
      to: parseAddresses(to),
      cc: showCc ? parseAddresses(cc) : [],
      bcc: showBcc ? parseAddresses(bcc) : [],
      subject: subject.trim(),
      html: plain ? textToHtml(editor.current?.innerText ?? "") : (editor.current?.innerHTML ?? ""),
      plainText: plain,
      inReplyTo: init.inReplyTo,
      references: init.references,
      sendKey: sendKey.current,
      ...secureFlags(sign, encrypt, canSign),
      readReceipt,
      followUp,
    };
    const attachments: AttachmentInput[] = files.map(({ key, size, ...input }) => {
      void key;
      void size;
      return input;
    });
    return { draft, attachments };
  };

  // Toujours la version à jour, pour le minuteur et la fermeture de la fenêtre.
  const collectRef = useRef(collect);
  collectRef.current = collect;

  /** Empreinte du contenu saisi (pièces jointes : sans leur contenu, seulement sa taille). */
  const fingerprintOf = (built: ReturnType<typeof collect>): string =>
    built ? JSON.stringify([built.draft, built.attachments.map((a) => ({ ...a, data: a.data?.length }))]) : "";
  const fingerprintRef = useRef(() => fingerprintOf(collectRef.current()));
  fingerprintRef.current = () => fingerprintOf(collectRef.current());
  const fingerprint = () => fingerprintRef.current();
  /** Le contenu diffère de celui ouvert ou du dernier enregistré. */
  const isDirty = () => reference.current !== null && fingerprint() !== reference.current;
  const acted = () => {
    userActed.current = true;
  };
  const accountRef = useRef(accountId);
  accountRef.current = accountId;

  /**
   * Enregistre le brouillon dans « Brouillons » (et une copie de secours sur
   * cet ordinateur tant que le serveur ne l'a pas). Renvoie `true` si tout est enregistré.
   */
  const saveDraft = useCallback(async (force = false): Promise<boolean> => {
    if (saving.current) await saving.current;
    if (closed.current) return true;
    // Chiffrement demandé sans certificat : ni brouillon en clair, ni copie de secours (audit S4).
    if (encryptionRef.current !== "ok") {
      if (encryptionRef.current === "unavailable") setStatus(t("Brouillon non enregistré : certificat de chiffrement indisponible"));
      return false;
    }
    // Rien de neuf : inutile de redéposer (sauf demande explicite d'un brouillon jamais enregistré).
    if (!isDirty() && (!force || draftId.current !== null)) {
      if (force) setStatus(t("Brouillon enregistré à {time}", { time: time() }));
      return true;
    }
    const built = collectRef.current();
    if (!built) return false;
    const marker = fingerprintOf(built);
    const backup = { accountId: accountRef.current, draft: built.draft, draftId: draftId.current };
    // Message à chiffrer (lot D4) : pas de copie de secours en clair sur cet ordinateur ;
    // le brouillon part chiffré dans « Brouillons ».
    if (built.draft.encrypt) clearBackup(backupKey.current);
    else writeBackup(backupKey.current, backup);
    setStatus(t("Enregistrement du brouillon…"));
    const job = api.saveDraft(accountRef.current, built.draft, built.attachments, draftId.current, allowPlainRef.current);
    saving.current = job.then(
      () => {},
      () => {},
    );
    try {
      const saved = await job;
      draftId.current = saved.id;
      reference.current = marker;
      if (!closed.current) setStatus(t("Brouillon enregistré à {time}", { time: time() }));
      clearBackup(backupKey.current);
      void notifyMain({ type: "draft" });
      return true;
    } catch (e) {
      const message = String(e);
      setStatus(
        isNetworkError(message)
          ? t("Hors connexion : brouillon gardé sur cet ordinateur")
          : t("Brouillon non enregistré : {message}", { message }),
      );
      return false;
    } finally {
      saving.current = null;
    }
  }, []);

  // Changement de compte d'envoi : la signature suit (si le message en contient une).
  // Certificats de signature : lus à l'ouverture ; « Signer » suit le réglage
  // du compte choisi.
  useEffect(() => {
    let alive = true;
    api
      .smimeSigners()
      .then((list) => alive && setSigners(list))
      .catch(() => {})
      .finally(() => alive && setSignersLoaded(true));
    return () => {
      alive = false;
    };
  }, []);
  useEffect(() => {
    const byDefault = signers.find((s) => s.accountId === accountId)?.signByDefault ?? false;
    // Envoi échoué (lot E1) : « Signer » reste tel que l'utilisateur l'avait mis.
    setSign(accountId === init.accountId && init.sign !== undefined ? init.sign : byDefault);
  }, [accountId, signers, init.accountId, init.sign]);
  // Chiffrer : les destinataires sans certificat sont nommés tout de suite.
  useEffect(() => {
    if (!encrypt || !canSign) {
      setUnencryptable([]);
      setUnverified([]);
      return;
    }
    let alive = true;
    const all = [...parseAddresses(to), ...(showCc ? parseAddresses(cc) : []), ...(showBcc ? parseAddresses(bcc) : [])];
    const timer = window.setTimeout(() => {
      api
        .smimeMissing(all)
        .then((check) => {
          if (!alive) return;
          setUnencryptable(check.missing);
          setUnverified(check.unverified);
        })
        .catch(() => {});
    }, 300);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [encrypt, canSign, to, cc, bcc, showCc, showBcc]);

  /** Signatures du compte d'envoi, proposées par le bouton « Signature » (lots T3, T4). */
  const signatureChoices = useMemo(
    () =>
      accountSignatures(accountId)
        .list.filter(signatureFilled)
        .map((e) => ({ id: e.id, label: e.name.trim() || t("Signature") })),
    [accountId],
  );

  /**
   * Insère une signature du compte d'envoi (lots T3, T4) : à la place de celle
   * déjà dans le message s'il y en a une, sinon sous le paragraphe du curseur.
   */
  const insertSignature = (id: string) => {
    const el = editor.current;
    if (!el) return;
    if (plain) {
      const text = plainSignatureText(accountId, id);
      if (text) document.execCommand("insertText", false, `\n${text}\n`);
      touched();
      return;
    }
    const content = signatureContent(accountId, id);
    if (!content) return;
    const existing = el.querySelector<HTMLElement>("[data-signature]");
    if (existing) {
      existing.dataset.signature = signatureMark(id);
      setHtml(existing, content);
    } else {
      const block = document.createElement("div");
      block.dataset.signature = signatureMark(id);
      setHtml(block, content);
      const sel = window.getSelection();
      const range = sel && sel.rangeCount > 0 ? sel.getRangeAt(0) : null;
      // Paragraphe du curseur, au premier niveau de l'éditeur ; sans curseur, en fin de message.
      let top: Node | null = range && range.startContainer !== el && el.contains(range.startContainer) ? range.startContainer : null;
      while (top && top.parentNode !== el) top = top.parentNode;
      if (top) el.insertBefore(block, top.nextSibling);
      else el.append(block);
    }
    touched();
  };

  /** Modèles proposés par le bouton « Modèles » (lot W3) : ceux du compte d'envoi et les communs. */
  const templateChoices = useMemo(
    () => templatesFor(accountId).map((m) => ({ id: m.id, label: m.name || t("Modèle"), subject: m.subject, html: m.html })),
    [accountId],
  );

  /**
   * Insère un modèle (lot W3) à l'endroit du curseur, à la place de la
   * sélection ; sans curseur dans le message, en tête. Son objet ne remplit
   * que celui d'un message qui n'en a pas encore.
   */
  const insertTemplate = async (id: string) => {
    const el = editor.current;
    const m = templateChoices.find((c) => c.id === id);
    if (!el || !m) return;
    if (m.subject && !subject.trim()) setSubject(m.subject);
    // Nettoyé de nouveau : un modèle peut venir d'une version antérieure ou d'une sauvegarde importée.
    const html = await cleanSignature(m.html);
    if (html && plain) {
      document.execCommand("insertText", false, htmlToPlain(html));
    } else if (html) {
      const sel = window.getSelection();
      let range = sel && sel.rangeCount > 0 && el.contains(sel.getRangeAt(0).startContainer) ? sel.getRangeAt(0) : null;
      if (!range) {
        range = document.createRange();
        range.setStart(el, 0);
      }
      range.deleteContents();
      const fragment = parseHtml(html);
      const last = fragment.lastChild;
      range.insertNode(fragment);
      if (last && sel) {
        const after = document.createRange();
        after.setStartAfter(last);
        sel.removeAllRanges();
        sel.addRange(after);
      }
    }
    touched();
  };

  const previousAccount = useRef(accountId);
  useEffect(() => {
    if (previousAccount.current === accountId) return;
    previousAccount.current = accountId;
    const block = editor.current?.querySelector<HTMLElement>("[data-signature]");
    if (!block) return;
    // Signature par défaut du nouveau compte (lot T4).
    const content = signatureContent(accountId);
    if (!content) {
      block.remove();
      return;
    }
    block.dataset.signature = signatureMark(accountSignatures(accountId).defaultId);
    setHtml(block, content);
  }, [accountId]);

  // Tant que l'utilisateur n'a rien fait, les changements d'état viennent de
  // l'ouverture (contenu initial, liste des comptes chargée, double rendu de
  // React en développement) : ils définissent le contenu de référence.
  // « Signer » et « Chiffrer » en font partie : le réglage « Signer tous les
  // messages », appliqué à l'arrivée des certificats, ne rend pas le message
  // « modifié » (audit B7), et les enfoncer relance l'enregistrement automatique.
  useEffect(() => {
    if (!userActed.current) {
      // Brouillon retrouvé : rien n'est encore sur le serveur, tout est « modifié ».
      reference.current = init.recovered ? "" : fingerprint();
      return;
    }
    touched();
  }, [accountId, to, cc, bcc, subject, files, plain, showCc, showBcc, sign, encrypt, signers, touched]);

  // Brouillon retrouvé au démarrage : enregistré tout de suite, pour qu'il ait
  // sa propre copie de secours et sa place sur le serveur (relecture complète n° 33).
  useEffect(() => {
    if (!init.recovered) return;
    const timer = window.setTimeout(() => void saveDraft(), 1_000);
    return () => window.clearTimeout(timer);
  }, [init.recovered, saveDraft]);

  // Enregistrement automatique quelques secondes après la dernière modification.
  useEffect(() => {
    if (changes === 0) return;
    const timer = window.setTimeout(() => void saveDraft(), AUTOSAVE_MS);
    return () => window.clearTimeout(timer);
  }, [changes, saveDraft]);

  // Fermeture de la fenêtre : on enregistre d'abord ce qui ne l'est pas encore.
  useEffect(
    () =>
      onCloseRequested(async () => {
        if (closed.current || !isDirty()) return;
        // Impossible d'enregistrer sans chiffrer : la fenêtre reste ouverte, avec la raison.
        if (encryptionRef.current === "unavailable") {
          setError(unavailableRef.current);
          return false;
        }
        await Promise.race([saveDraft(), new Promise((r) => window.setTimeout(r, 8000))]);
      }),
    [saveDraft],
  );

  /** « Abandonner » : confirmation s'il y a quelque chose à perdre. */
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const askDiscard = () => {
    const hasContent =
      draftId.current !== null ||
      isDirty() ||
      to.trim() !== "" ||
      subject.trim() !== "" ||
      files.length > 0;
    if (hasContent) setConfirmDiscard(true);
    else void discard();
  };

  const discard = async () => {
    setConfirmDiscard(false);
    closed.current = true;
    clearBackup(backupKey.current);
    // Un enregistrement automatique en cours doit finir : le brouillon qu'il
    // crée ou remplace sur le serveur est supprimé lui aussi (relecture F12).
    if (saving.current) await saving.current;
    onDiscard(draftId.current);
  };

  /** Pièce jointe annoncée mais absente : mot trouvé (fenêtre d'avertissement ouverte). */
  const [missingAttachment, setMissingAttachment] = useState<string | null>(null);

  /** Heure choisie par « Envoyer plus tard » (lot W2), gardée si l'avertissement de pièce jointe s'interpose. */
  const later = useRef<number | null>(null);
  /** Fenêtre « Choisir la date et l'heure » : valeur du champ, ou null si fermée. */
  const [laterInput, setLaterInput] = useState<string | null>(null);

  const sendLater = (at: number) => {
    later.current = at;
    void send();
  };

  const sendNow = () => {
    later.current = null;
    void send();
  };

  const send = async (checked = false) => {
    // Le drapeau d'état n'est vu qu'au rendu suivant : deux clics rapprochés
    // (ou Ctrl+Entrée et un clic) passeraient tous les deux (essai de BE1).
    if (sending || sendingNow.current) return;
    const built = collect();
    if (!built) return setError(t("Choisissez le compte d'envoi."));
    const { draft, attachments } = built;
    if (later.current !== null && draft.encrypt) {
      later.current = null;
      return setError(t("Un message à chiffrer ne peut pas être programmé : envoyez-le maintenant."));
    }
    if (encryption === "unavailable") return setError(unavailableText);
    if (encryption === "waiting") return setError(t("Lecture des certificats en cours : réessayez dans un instant."));
    if (draft.to.length + draft.cc.length + draft.bcc.length === 0) {
      toInput.current?.focus();
      return setError(t("Ajoutez au moins un destinataire."));
    }
    if (total > MAX_TOTAL) {
      return setError(
        t("Pièces jointes trop volumineuses : {size} (limite {limit}).", { size: fileSize(total), limit: fileSize(MAX_TOTAL) }),
      );
    }
    if (!checked && files.length === 0 && loadSettings().attachmentReminder && editor.current) {
      const word = attachmentMention(`${draft.subject}\n${ownText(editor.current, plain)}`);
      if (word) return setMissingAttachment(word);
    }
    setError(null);
    sendingNow.current = true;
    setSending(true);
    // Un enregistrement en cours doit finir : son identifiant sera supprimé après l'envoi.
    if (saving.current) await saving.current;
    closed.current = true;
    // Envoi en arrière-plan (lot E1) : la fenêtre se ferme tout de suite. La copie de
    // secours, à jour, reste jusqu'à ce que le backend ait envoyé le message (sauf
    // message à chiffrer : jamais de copie en clair, lot D4).
    // Aperçu navigateur : pas de backend pour la retirer après l'envoi, que la maquette
    // fait aussitôt (un échec rouvre la rédaction, qui écrit la sienne).
    if (!runningInTauri) clearBackup(backupKey.current);
    else if (!draft.encrypt) writeBackup(backupKey.current, { accountId, draft, draftId: draftId.current });
    try {
      const at = later.current;
      if (at !== null && onSchedule) await onSchedule(accountId, draft, init.answeredId, attachments, draftId.current, at);
      else await onSend(accountId, draft, init.answeredId, attachments, draftId.current);
    } catch (e) {
      closed.current = false;
      setError(String(e));
      sendingNow.current = false;
      setSending(false);
    }
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      sendNow();
    }
    if (e.key.toLowerCase() === "s" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      void saveDraft(true);
    }
  };

  return (
    <section
      className={dropping ? "pane reading compose dropping" : "pane reading compose"}
      aria-label={TITLES[init.mode]}
      onKeyDown={onKeyDown}
      onKeyDownCapture={acted}
      onPointerDownCapture={acted}
      onPasteCapture={acted}
      onDropCapture={acted}
      onDragOver={(e) => {
        if (!hasFiles(e) || sending) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        setDropping(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false);
      }}
      onDrop={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        setDropping(false);
        void addFiles(e.dataTransfer.files);
      }}
    >
      <div className="compose-actions">
        <Button
          appearance="primary"
          icon={sending ? <LibrixSpinner size={20} /> : <Icon name="sent" />}
          disabled={sending}
          onClick={sendNow}
          title={t("Envoyer (Ctrl+Entrée)")}
        >
          {t("Envoyer")}
        </Button>
        {/* Envoyer plus tard (lot W2) : jamais pour un message à chiffrer. */}
        {onSchedule && (
          <Menu positioning="below-start">
            <MenuTrigger disableButtonEnhancement>
              <Button
                appearance="primary"
                className="send-later-btn"
                icon={<Icon name="chevron-down" size={16} />}
                disabled={sending || encrypt}
                aria-label={t("Envoyer plus tard")}
                title={
                  encrypt
                    ? t("Un message à chiffrer ne peut pas être programmé : il n'est jamais gardé en clair.")
                    : t("Envoyer plus tard")
                }
              />
            </MenuTrigger>
            <MenuPopover className="send-later-menu">
              <MenuList>
                {sendLaterChoices(new Date()).map((c) => (
                  <MenuItem key={c.at} icon={<Icon name="scheduled" />} secondaryContent={longDate(c.at)} onClick={() => sendLater(c.at)}>
                    {c.label}
                  </MenuItem>
                ))}
                <MenuDivider />
                <MenuItem onClick={() => setLaterInput(toLocalInput(new Date(Date.now() + 24 * 3600 * 1000)))}>
                  {t("Choisir la date et l'heure…")}
                </MenuItem>
              </MenuList>
            </MenuPopover>
          </Menu>
        )}
        <Button
          appearance="subtle"
          icon={<Icon name="save" />}
          disabled={sending}
          onClick={() => void saveDraft(true)}
          title={t("Enregistrer dans « Brouillons » (Ctrl+S)")}
        >
          {t("Enregistrer")}
        </Button>
        <Button appearance="subtle" icon={<Icon name="delete" />} disabled={sending} onClick={askDiscard}>
          {t("Abandonner")}
        </Button>
        {canSign && (
          <ToggleButton
            appearance="subtle"
            checked={sign}
            icon={<Icon name="signature-ok" />}
            disabled={sending}
            onClick={() => setSign((on) => !on)}
            title={t("Signer le message avec votre certificat S/MIME : le destinataire peut vérifier qu'il vient de vous et n'a pas été modifié.")}
          >
            {t("Signer")}
          </ToggleButton>
        )}
        <ToggleButton
          appearance="subtle"
          checked={readReceipt}
          icon={<Icon name="read-receipt" />}
          disabled={sending}
          onClick={() => setReadReceipt((on) => !on)}
          title={t("Demander au destinataire un accusé de lecture : il est libre de l'envoyer ou non.")}
        >
          {t("Accusé de lecture")}
        </ToggleButton>
        <Menu positioning="below-start">
          <MenuTrigger disableButtonEnhancement>
            <ToggleButton
              appearance="subtle"
              checked={followUp !== null}
              icon={<Icon name="later-due" />}
              disabled={sending}
              title={
                followUp !== null
                  ? t("Relance : {date}, si personne n'a répondu", { date: longDate(followUp) })
                  : t("Être prévenu si personne ne répond à ce message")
              }
            >
              {t("Relance")}
            </ToggleButton>
          </MenuTrigger>
          <MenuPopover>
            <FollowUpMenuList value={followUp} onPick={setFollowUp} onChoose={() => setChoosingFollowUp(true)} />
          </MenuPopover>
        </Menu>
        {choosingFollowUp && <FollowUpDialog onPick={setFollowUp} onClose={() => setChoosingFollowUp(false)} />}
        {(canSign || encrypt) && (
          <ToggleButton
            appearance="subtle"
            checked={encrypt}
            icon={<Icon name="encrypted" />}
            disabled={sending}
            onClick={() => {
              setAllowPlain(encrypt);
              setEncrypt(!encrypt);
            }}
            title={t("Chiffrer le message : seuls les destinataires pourront le lire (il faut avoir reçu de chacun un message signé).")}
          >
            {t("Chiffrer")}
          </ToggleButton>
        )}
        <input
          ref={filePicker}
          type="file"
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files) void addFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <span className="compose-title muted" aria-live="polite">
          {status ?? TITLES[init.mode]}
        </span>
      </div>

      {error && (
        <MessageBar intent="error" className="compose-error">
          <MessageBarBody>{error}</MessageBarBody>
        </MessageBar>
      )}
      {encryption === "unavailable" && (
        <MessageBar intent="warning" className="compose-error">
          <MessageBarBody>{unavailableText}</MessageBarBody>
        </MessageBar>
      )}
      {unverified.length > 0 && unencryptable.length === 0 && (
        <MessageBar intent="warning" className="compose-error">
          <MessageBarBody>
            {t(
              "Certificat d'une autorité inconnue pour : {addresses}. Avant d'écrire des informations sensibles, vérifiez avec eux son empreinte (Paramètres › Sécurité).",
              { addresses: unverified.join(", ") },
            )}
          </MessageBarBody>
        </MessageBar>
      )}
      {unencryptable.length > 0 && (
        <MessageBar intent="warning" className="compose-error">
          <MessageBarBody>
            {t("Impossible de chiffrer pour : {addresses}. Il faut avoir reçu de chacun un message signé, ou envoyer sans chiffrer.", {
              addresses: unencryptable.join(", "),
            })}
          </MessageBarBody>
        </MessageBar>
      )}

      <div className="compose-fields">
        <label className="compose-label" htmlFor="compose-from">{t("De")}</label>
        <Select id="compose-from" value={accountId} onChange={(_, d) => setAccountId(d.value)} disabled={sending}>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.email} — {a.name}
            </option>
          ))}
        </Select>
        <span />

        <label className="compose-label" htmlFor="compose-to">{t("À")}</label>
        <AddressInput
          id="compose-to"
          ref={toInput}
          value={to}
          onChange={setTo}
          placeholder={t("Nom ou adresse : les contacts sont proposés")}
        />
        <span className="compose-ccbcc">
          {!showCc && (
            <Button size="small" appearance="transparent" onClick={() => setShowCc(true)}>
              {t("Cc")}
            </Button>
          )}
          {!showBcc && (
            <Button size="small" appearance="transparent" onClick={() => setShowBcc(true)}>
              {t("Cci")}
            </Button>
          )}
        </span>

        {showCc && (
          <>
            <label className="compose-label" htmlFor="compose-cc">{t("Cc")}</label>
            <AddressInput id="compose-cc" value={cc} onChange={setCc} />
            <span />
          </>
        )}
        {showBcc && (
          <>
            <label className="compose-label" htmlFor="compose-bcc">{t("Cci")}</label>
            <AddressInput id="compose-bcc" value={bcc} onChange={setBcc} />
            <span />
          </>
        )}

        <span />
        <Input
          ref={subjectInput}
          appearance="underline"
          value={subject}
          onChange={(_, d) => setSubject(d.value)}
          placeholder={t("Ajouter un objet")}
          aria-label={t("Objet")}
          className="compose-subject"
        />
        <span />
      </div>

      {files.length > 0 && (
        <div className="attachment-list compose-attachments">
          {files.map((f) => (
            <div key={f.key} className="attachment-card" title={f.name}>
              <FileTypeIcon name={f.name} contentType={f.contentType} />
              <div className="attachment-text">
                <span className="attachment-name">{f.name}</span>
                <span className="attachment-size">{fileSize(f.size)}</span>
              </div>
              <Button
                size="small"
                appearance="subtle"
                icon={<Icon name="close" size={16} />}
                title={t("Retirer")}
                aria-label={t("Retirer {name}", { name: f.name })}
                disabled={sending}
                onClick={() => setFiles((list) => list.filter((x) => x.key !== f.key))}
              />
            </div>
          ))}
          {files.length > 1 && (
            <span className={total > MAX_TOTAL ? "attachment-total over" : "attachment-total"}>
              {total > MAX_TOTAL
                ? t("{n} fichiers · {size}, au-delà de la limite de {limit}", { n: files.length, size: fileSize(total), limit: fileSize(MAX_TOTAL) })
                : t("{n} fichiers · {size}", { n: files.length, size: fileSize(total) })}
            </span>
          )}
        </div>
      )}

      <FormatToolbar
        editor={editor}
        disabled={sending}
        plain={plain}
        onPlainChange={switchFormat}
        onAttach={() => filePicker.current?.click()}
        signatures={signatureChoices}
        onSignature={insertSignature}
        templates={templateChoices}
        onTemplate={(id) => void insertTemplate(id).catch((e: unknown) => setError(String(e)))}
        subject={subjectInput}
        onSubjectChange={setSubject}
        emojiShortcut
      />

      <div
        ref={editor}
        className={plain ? "compose-editor plain" : "compose-editor"}
        contentEditable={sending ? false : plain ? "plaintext-only" : true}
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label={t("Corps du message")}
        onInput={touched}
      />
      {dropping && <div className="drop-hint">{t("Déposez les fichiers pour les joindre")}</div>}
      {laterInput !== null && (
        <Dialog open onOpenChange={(_, d) => !d.open && setLaterInput(null)}>
          <DialogSurface className="small-dialog">
            <DialogBody>
              <DialogTitle>{t("Envoyer plus tard")}</DialogTitle>
              <DialogContent>
                <p className="dialog-text">{t("Le message partira à cette heure si Librix Mail est ouvert, sinon à son prochain démarrage.")}</p>
                <Input
                  type="datetime-local"
                  aria-label={t("Date et heure d'envoi")}
                  value={laterInput}
                  onChange={(_, d) => setLaterInput(d.value)}
                />
                {laterInput !== "" && parseSendLater(laterInput, new Date()) === null && (
                  <p className="muted small">{t("Choisissez une heure à venir, dans l'année.")}</p>
                )}
              </DialogContent>
              <DialogActions>
                <ActionButtons>
                  <Button
                    appearance="primary"
                    icon={<Icon name="scheduled" />}
                    disabled={parseSendLater(laterInput, new Date()) === null}
                    onClick={() => {
                      const at = parseSendLater(laterInput, new Date());
                      setLaterInput(null);
                      if (at !== null) sendLater(at);
                    }}
                  >
                    {t("Programmer")}
                  </Button>
                  <Button onClick={() => setLaterInput(null)}>{t("Annuler")}</Button>
                </ActionButtons>
              </DialogActions>
            </DialogBody>
          </DialogSurface>
        </Dialog>
      )}
      {missingAttachment && (
        <Dialog open onOpenChange={(_, d) => !d.open && setMissingAttachment(null)}>
          <DialogSurface className="small-dialog">
            <DialogBody>
              <DialogTitle>{t("Pièce jointe oubliée ?")}</DialogTitle>
              <DialogContent>
                <p className="dialog-text">
                  {t("Le message mentionne « {word} », mais aucun fichier n'est joint.", { word: missingAttachment })}
                </p>
              </DialogContent>
              <DialogActions>
                <ActionButtons>
                  <Button
                    onClick={() => {
                      setMissingAttachment(null);
                      void send(true);
                    }}
                  >
                    {t("Envoyer quand même")}
                  </Button>
                  <Button
                    appearance="primary"
                    icon={<Icon name="attachment" />}
                    onClick={() => {
                      setMissingAttachment(null);
                      filePicker.current?.click();
                    }}
                  >
                    {t("Joindre un fichier")}
                  </Button>
                </ActionButtons>
              </DialogActions>
            </DialogBody>
          </DialogSurface>
        </Dialog>
      )}
      {confirmDiscard && (
        <Dialog open onOpenChange={(_, d) => !d.open && setConfirmDiscard(false)}>
          <DialogSurface className="small-dialog">
            <DialogBody>
              <DialogTitle>{t("Supprimer le brouillon ?")}</DialogTitle>
              <DialogContent>
                <p className="dialog-text">
                  {draftId.current !== null
                    ? t("Ce message sera fermé et son brouillon supprimé du dossier « Brouillons ».")
                    : t("Ce message sera fermé sans être enregistré.")}
                </p>
              </DialogContent>
              <DialogActions>
                <ActionButtons>
                  <Button appearance="primary" className="danger-button" onClick={discard}>
                    {t("Supprimer")}
                  </Button>
                  <Button onClick={() => setConfirmDiscard(false)}>{t("Annuler")}</Button>
                </ActionButtons>
              </DialogActions>
            </DialogBody>
          </DialogSurface>
        </Dialog>
      )}
    </section>
  );
}
