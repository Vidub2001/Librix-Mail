// Règles de classement : appliquées automatiquement aux nouveaux messages des
// boîtes de réception, ou à la demande sur un dossier. Le déplacement peut viser
// un dossier d'un autre compte. Règles gardées dans le stockage local (donc
// comprises dans la sauvegarde de la configuration).
import { useEffect, useState } from "react";
import { api } from "./api";
import { secureStore } from "./secure-store";
import { applySync, knownRevisions, type KnownList, type ListSync } from "./lists";
import { t } from "./i18n";
import { randomId } from "./text";
import type { Folder, Message, MessageSummary, MoveReport } from "./types";

export type RuleField = "from" | "recipients" | "subject" | "body" | "attachment" | "label";
export type RuleOp = "contains" | "notContains" | "is" | "startsWith" | "endsWith" | "yes" | "no";

export interface RuleCondition {
  field: RuleField;
  op: RuleOp;
  value: string;
}

export type RuleActionType = "move" | "markRead" | "flag" | "label" | "delete";

export interface RuleAction {
  type: RuleActionType;
  /** Dossier de destination (« move »), éventuellement d'un autre compte. */
  folderId?: string;
  /** Étiquette à poser (« label », lot ET) : son mot-clé IMAP. */
  label?: string;
}

export interface Rule {
  id: string;
  name: string;
  enabled: boolean;
  /** Compte dont les messages sont examinés ; « all » : tous. */
  account: string;
  /** Toutes les conditions, ou au moins une. */
  match: "all" | "any";
  conditions: RuleCondition[];
  actions: RuleAction[];
  /** Ne pas appliquer les règles suivantes au message. */
  stop: boolean;
}

export const FIELDS: { value: RuleField; label: string }[] = [
  { value: "from", label: t("Expéditeur") },
  { value: "recipients", label: t("Destinataires (À, Cc)") },
  { value: "subject", label: t("Objet") },
  { value: "body", label: t("Début du message") },
  { value: "attachment", label: t("Pièce jointe") },
  { value: "label", label: t("Étiquette") },
];

export const TEXT_OPS: { value: RuleOp; label: string }[] = [
  { value: "contains", label: t("contient") },
  { value: "notContains", label: t("ne contient pas") },
  { value: "is", label: t("est") },
  { value: "startsWith", label: t("commence par") },
  { value: "endsWith", label: t("se termine par") },
];

export const ATTACHMENT_OPS: { value: RuleOp; label: string }[] = [
  { value: "yes", label: t("présente") },
  { value: "no", label: t("absente") },
];

/** Condition sur une étiquette (lot ET) : la valeur est son mot-clé. */
export const LABEL_OPS: { value: RuleOp; label: string }[] = [
  { value: "yes", label: t("est posée") },
  { value: "no", label: t("n'est pas posée") },
];

export const ACTIONS: { value: RuleActionType; label: string }[] = [
  { value: "move", label: t("Déplacer vers") },
  { value: "markRead", label: t("Marquer comme lu") },
  { value: "flag", label: t("Marquer d'un indicateur") },
  { value: "label", label: t("Étiqueter") },
  { value: "delete", label: t("Supprimer (vers « Éléments supprimés »)") },
];

// ------------------------------------------------------------------ stockage

const KEY = "librix.rules";
/**
 * Version 3 : empreinte complétée de l'UID (`doneKey`). La version 1 gardait
 * des numéros de message, la version 2 confondait deux messages du même
 * expéditeur, à la même seconde, de même objet (relecture complète n° 50).
 * À la première lecture de la version 3, chaque boîte est seulement notée :
 * les règles ne repassent pas sur les messages déjà présents.
 */
const DONE_KEY = "librix.rules.done.v3";
/**
 * Messages déplacés par une règle (empreinte → date) : les règles des boîtes
 * de réception ne les reclassent plus, sinon deux règles qui se renvoient un
 * message d'une boîte à l'autre le feraient circuler à chaque synchronisation
 * (lot B1). Gardés 30 jours.
 */
const MOVED_KEY = "librix.rules.moved";
const MOVED_MS = 30 * 86_400_000;
const CHANGED = "librix-rules";

export function loadRules(): Rule[] {
  try {
    const list = JSON.parse(secureStore.getItem(KEY) ?? "[]") as Rule[];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function saveRules(rules: Rule[]) {
  try {
    secureStore.setItem(KEY, JSON.stringify(rules));
  } catch {
    // stockage indisponible : règles valables jusqu'à la fermeture
  }
  window.dispatchEvent(new Event(CHANGED));
}

export function useRules(): Rule[] {
  const [rules, setRules] = useState(loadRules);
  useEffect(() => {
    const reload = () => setRules(loadRules());
    window.addEventListener(CHANGED, reload);
    window.addEventListener("storage", reload);
    return () => {
      window.removeEventListener(CHANGED, reload);
      window.removeEventListener("storage", reload);
    };
  }, []);
  return rules;
}

export function newRule(account = "all"): Rule {
  return {
    id: `r${Date.now().toString(36)}${randomId(4)}`,
    name: "",
    enabled: true,
    account,
    match: "all",
    conditions: [{ field: "from", op: "contains", value: "" }],
    actions: [{ type: "move", folderId: "" }],
    stop: true,
  };
}

/**
 * Empreinte stable d'un message : les numéros de message changent d'une session
 * à l'autre (ils sont attribués au démarrage), ils ne peuvent donc pas servir à
 * savoir quels messages les règles ont déjà examinés. Hachage 53 bits (cyrb53)
 * de l'expéditeur, de la date et de l'objet.
 */
export function messageKey(m: MessageSummary): string {
  const text = `${m.fromEmail}\u0000${m.date}\u0000${m.subject}`;
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/**
 * Empreinte d'un message dans sa boîte, pour la liste « déjà examinés » :
 * celle de `messageKey`, complétée de l'UID (deux alertes identiques
 * arrivées dans la même seconde restent deux messages). `messageKey` seule
 * sert aux messages déplacés, dont l'UID change d'un dossier à l'autre.
 */
export function doneKey(m: MessageSummary): string {
  return m.uid ? `${messageKey(m)}.${m.uid}` : messageKey(m);
}

/**
 * Repère d'une boîte de réception (audit P8) : `UIDVALIDITY`, plus grand UID
 * examiné, et UID des messages à retenter. Il remplace la liste des
 * empreintes de la version 3, qui grossissait avec la boîte (au-delà de
 * 200 000 messages environ, elle dépassait le stockage de la fenêtre sans le
 * dire) et se rehachait en entier à chaque passage.
 */
export interface InboxMark {
  validity: number | null;
  maxUid: number;
  retry: number[];
}

export const MARKS_KEY = "librix.rules.marks.v1";

function loadMarks(): Record<string, InboxMark> {
  try {
    const marks = JSON.parse(localStorage.getItem(MARKS_KEY) ?? "{}") as unknown;
    return marks && typeof marks === "object" ? (marks as Record<string, InboxMark>) : {};
  } catch {
    return {};
  }
}

function saveMarks(marks: Record<string, InboxMark>) {
  try {
    localStorage.setItem(MARKS_KEY, JSON.stringify(marks));
  } catch {
    // stockage indisponible : la boîte sera seulement notée au prochain démarrage
  }
}

/** Plus grand UID de `messages`, au moins `floor`. */
function maxUid(messages: readonly MessageSummary[], floor: number): number {
  return messages.reduce((max, m) => Math.max(max, m.uid ?? 0), floor);
}

/**
 * Repère tiré d'une liste « examinés » de la version 3 : le plus grand UID
 * examiné, et à retenter les messages plus anciens qui n'y étaient pas.
 */
export function markFromLegacy(messages: readonly MessageSummary[], done: readonly string[], validity: number | null): InboxMark {
  const examined = new Set(done);
  const seen = messages.filter((m) => examined.has(doneKey(m)));
  const top = maxUid(seen, 0);
  const retry = messages.filter((m) => !examined.has(doneKey(m)) && m.uid && m.uid <= top).map((m) => m.uid ?? 0);
  return { validity, maxUid: top, retry };
}

function loadDone(): Record<string, string[]> {
  try {
    // Anciennes versions : numéros instables, puis empreintes sans UID.
    localStorage.removeItem("librix.rules.done");
    localStorage.removeItem("librix.rules.done.v2");
    return JSON.parse(secureStore.getItem(DONE_KEY) ?? "{}") as Record<string, string[]>;
  } catch {
    return {};
  }
}

function saveDone(done: Record<string, string[]>) {
  try {
    // Plus rien à convertir : l'ancienne liste disparaît.
    if (Object.keys(done).length === 0) return secureStore.removeItem(DONE_KEY);
    secureStore.setItem(DONE_KEY, JSON.stringify(done));
  } catch {
    // stockage indisponible : examen refait au prochain démarrage (sans effet sur les messages déjà classés)
  }
}

function loadMoved(): Record<string, number> {
  try {
    const moved = JSON.parse(secureStore.getItem(MOVED_KEY) ?? "{}") as unknown;
    return moved && typeof moved === "object" ? (moved as Record<string, number>) : {};
  } catch {
    return {};
  }
}

/**
 * Messages remis dans leur boîte par Librix Mail lui-même (« Me le rappeler
 * plus tard », lot PT) : les règles ne les reclassent pas, mais ils sont
 * annoncés s'ils arrivent non lus, comme ceux qu'une règle a déplacés.
 */
export function exemptFromRules(messages: readonly MessageSummary[]) {
  noteMoved(messages.map(messageKey));
}

/** Note les messages déplacés par une règle ; oublie ceux de plus de 30 jours. */
function noteMoved(keys: string[], now = Date.now()) {
  if (keys.length === 0) return;
  const moved = loadMoved();
  for (const k of keys) moved[k] = now;
  const kept = Object.fromEntries(Object.entries(moved).filter(([, at]) => now - at < MOVED_MS));
  try {
    secureStore.setItem(MOVED_KEY, JSON.stringify(kept));
  } catch {
    // stockage indisponible : protection contre les boucles valable jusqu'à la fermeture seulement
  }
}

// ------------------------------------------------------------------ évaluation

/** Minuscules, sans accents ni espaces superflus. */
const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

function textMatches(op: RuleOp, candidates: string[], value: string): boolean {
  const v = norm(value);
  const test = (c: string) => {
    const t = norm(c);
    switch (op) {
      case "contains":
        return t.includes(v);
      case "notContains":
        return !t.includes(v);
      case "is":
        return t === v;
      case "startsWith":
        return t.startsWith(v);
      case "endsWith":
        return t.endsWith(v);
      default:
        return false;
    }
  };
  // « ne contient pas » : vrai si aucun des textes ne contient la valeur.
  return op === "notContains" ? candidates.every(test) : candidates.some(test);
}

/** Une règle a-t-elle besoin des destinataires (lecture du message complet) ? */
const needsRecipients = (r: Rule) => r.conditions.some((c) => c.field === "recipients");

function conditionMatches(c: RuleCondition, m: MessageSummary, full: Message | null): boolean {
  switch (c.field) {
    case "attachment":
      return c.op === "no" ? !m.hasAttachments : m.hasAttachments;
    case "label": {
      const has = hasKeyword(m, c.value);
      return c.op === "no" ? !has : has;
    }
    case "from":
      return textMatches(c.op, [m.fromEmail, m.fromName, `${m.fromName} <${m.fromEmail}>`], c.value);
    case "subject":
      return textMatches(c.op, [m.subject], c.value);
    case "body":
      return textMatches(c.op, [m.preview], c.value);
    case "recipients": {
      const list = full ? [...full.toList, ...full.ccList, full.to] : [];
      return textMatches(c.op, list.length ? list : [""], c.value);
    }
  }
}

/** Le message porte-t-il ce mot-clé (casse ignorée) ? */
const hasKeyword = (m: MessageSummary, key: string) => (m.flags.keywords ?? []).some((k) => k.toLowerCase() === key.trim().toLowerCase());

/** Action complète : dossier choisi pour un déplacement, étiquette pour « Étiqueter ». */
export const actionReady = (a: RuleAction) => (a.type === "move" ? !!a.folderId : a.type === "label" ? !!a.label : true);

export function ruleMatches(r: Rule, m: MessageSummary, full: Message | null): boolean {
  const valid = r.conditions.filter((c) => c.field === "attachment" || c.value.trim() !== "");
  if (valid.length === 0) return false;
  return r.match === "all"
    ? valid.every((c) => conditionMatches(c, m, full))
    : valid.some((c) => conditionMatches(c, m, full));
}

/** Règle utilisable : active, avec au moins une condition et une action complètes. */
export function ruleReady(r: Rule): boolean {
  const conditions = r.conditions.some((c) => c.field === "attachment" || c.value.trim() !== "");
  const actions = r.actions.some(actionReady);
  return r.enabled && conditions && actions;
}

export interface RulesReport {
  /** Messages concernés par au moins une règle. */
  matched: number;
  moved: number;
  failed: string[];
  /** Messages non examinés (message complet illisible) : à retenter plus tard. */
  skipped?: number[];
  /** Messages déplacés, supprimés ou marqués comme lus par une règle. */
  handled?: number[];
}

/** Passage des règles sur les boîtes de réception, et ce qui y est arrivé. */
export interface InboxReport extends RulesReport {
  /**
   * Nouveaux messages non lus restés dans leur boîte après les règles : ceux
   * qu'on annonce (lot B4 ; un message mis à la corbeille par une règle ne
   * produit plus de notification).
   */
  arrivals: MessageSummary[];
  /**
   * Nouveaux messages restés dans leur boîte après les règles, lus ou non :
   * ceux auxquels l'absence répondue par Librix Mail peut répondre (lot AC).
   */
  kept: MessageSummary[];
}

/**
 * Applique les règles aux messages (tous du même dossier `folder`) : indicateurs
 * d'abord, puis un seul déplacement par message (le premier demandé ; une
 * suppression l'emporte sur un déplacement).
 */
export async function applyRules(messages: MessageSummary[], folder: Folder, rules: Rule[]): Promise<RulesReport> {
  const active = rules.filter((r) => ruleReady(r) && (r.account === "all" || r.account === folder.accountId));
  const report: RulesReport = { matched: 0, moved: 0, failed: [], skipped: [], handled: [] };
  if (active.length === 0 || messages.length === 0) return report;

  const seen: number[] = [];
  const flagged: number[] = [];
  /** Étiquettes à poser (mot-clé → messages), lot ET. */
  const labels = new Map<string, number[]>();
  const trash: number[] = [];
  const moves = new Map<string, number[]>();

  for (const m of messages) {
    let full: Message | null = null;
    let destination: string | null = null;
    let remove = false;
    let hit = false;
    let unreadable = false;
    for (const r of active) {
      if (needsRecipients(r) && !full) {
        try {
          full = await api.getMessage(m.id);
        } catch {
          full = null;
        }
        // Destinataires inconnus : une règle « ne contiennent pas » serait
        // vraie à tort (relecture F9). Le message n'est pas examiné cette
        // fois-ci ; il le sera au prochain passage.
        if (!full) {
          unreadable = true;
          break;
        }
      }
      if (!ruleMatches(r, m, full)) continue;
      hit = true;
      for (const a of r.actions) {
        if (a.type === "markRead" && !m.flags.seen) seen.push(m.id);
        if (a.type === "flag" && !m.flags.flagged) flagged.push(m.id);
        if (a.type === "label" && a.label && !hasKeyword(m, a.label)) labels.set(a.label, [...(labels.get(a.label) ?? []), m.id]);
        if (a.type === "delete") remove = true;
        if (a.type === "move" && a.folderId && a.folderId !== folder.id && destination === null) destination = a.folderId;
      }
      if (r.stop) break;
    }
    if (unreadable) {
      report.skipped?.push(m.id);
      continue;
    }
    if (!hit) continue;
    report.matched++;
    if (remove) trash.push(m.id);
    else if (destination) moves.set(destination, [...(moves.get(destination) ?? []), m.id]);
  }
  report.handled = [...seen, ...trash, ...[...moves.values()].flat()];

  const unique = (ids: number[]) => [...new Set(ids)];
  // Messages effectivement déplacés (ou mis en attente hors connexion) : notés
  // pour que les règles des boîtes de réception ne les reclassent plus.
  const keyOf = new Map(messages.map((m) => [m.id, messageKey(m)]));
  const movedKeys: string[] = [];
  const note = (ids: number[], r: MoveReport) => {
    const failed = new Set(r.failed.map((f) => f.id));
    for (const id of ids) if (!failed.has(id)) movedKeys.push(keyOf.get(id) ?? "");
  };
  try {
    if (seen.length) await api.setSeen(unique(seen), true);
    if (flagged.length) await api.setFlagged(unique(flagged), true);
    for (const [key, ids] of labels) await api.setLabel(unique(ids), key, true);
  } catch (e) {
    report.failed.push(String(e));
  }
  for (const [target, ids] of moves) {
    try {
      const r = await api.moveMessages(ids, target);
      note(ids, r);
      report.moved += r.moved.length + (r.queued ?? 0);
      report.failed.push(...r.failed.map((f) => f.reason));
    } catch (e) {
      report.failed.push(String(e));
    }
  }
  if (trash.length) {
    try {
      const r = await api.moveToRole(trash, "trash");
      note(trash, r);
      report.moved += r.moved.length + (r.queued ?? 0);
      report.failed.push(...r.failed.map((f) => f.reason));
    } catch (e) {
      report.failed.push(String(e));
    }
  }
  noteMoved(movedKeys.filter(Boolean));
  return report;
}

let running = false;

/**
 * Dossiers tout juste synchronisés par la liste affichée (lot RC2), avec
 * l'heure : les règles, lancées aussitôt après, les lisent dans le cache au
 * lieu de les synchroniser une seconde fois.
 */
const freshlySynced = new Map<string, number>();
/** Délai pendant lequel une synchronisation est considérée comme toute fraîche. */
const FRESH_MS = 10_000;

/** Note des dossiers que la liste affichée vient de synchroniser sans erreur. */
export function noteSynced(folderIds: string[]): void {
  const now = Date.now();
  for (const id of folderIds) freshlySynced.set(id, now);
}

/**
 * Listes des dossiers `ids` dans leur ordre : synchronisées avec les serveurs,
 * sauf celles qui viennent de l'être, lues dans le cache.
 */
async function freshLists(ids: string[], known: (number | null)[]): Promise<ListSync[]> {
  const now = Date.now();
  const fresh = ids.map((id) => now - (freshlySynced.get(id) ?? 0) < FRESH_MS);
  const pick = (keep: boolean) => ids.flatMap((id, i) => (fresh[i] === keep ? [{ id, known: known[i] ?? null }] : []));
  const [cached, synced] = [pick(true), pick(false)];
  const [fromCache, fromServer] = await Promise.all([
    cached.length > 0 ? api.cachedChangedLists(cached.map((x) => x.id), cached.map((x) => x.known)) : Promise.resolve([]),
    // Lot VS4 : une boîte de réception inchangée depuis sa dernière relecture n'est pas relue.
    synced.length > 0
      ? api.syncChangedLists(
          synced.map((x) => x.id),
          synced.map((x) => x.known),
          "ifChanged",
        )
      : Promise.resolve([]),
  ]);
  const byId = new Map([...fromCache, ...fromServer].map((r) => [r.folderId, r]));
  return ids.flatMap((id) => {
    const r = byId.get(id);
    return r ? [r] : [];
  });
}
/** Listes des boîtes de réception au passage précédent, avec leur version (audit P8). */
const inboxLists = new Map<string, KnownList>();

/**
 * Nouveaux messages des boîtes de réception : chaque boîte est synchronisée,
 * puis les messages jamais examinés passent par les règles (s'il y en a), et
 * les non-lus qui restent sont rendus dans `arrivals`, pour les annoncer. À la première
 * rencontre d'une boîte, les messages présents sont seulement notés (les
 * règles ne s'appliquent qu'aux arrivées ; « Appliquer maintenant » pour le reste).
 * Les messages arrivés pendant que l'application était fermée sont des arrivées
 * comme les autres : ils passent par les règles au premier tour. Un message
 * qu'une règle a déjà déplacé n'est plus reclassé (protection contre les boucles).
 */
export async function runInboxRules(folders: Folder[]): Promise<InboxReport | null> {
  if (running) return null;
  const rules = loadRules().filter(ruleReady);
  running = true;
  const total: InboxReport = { matched: 0, moved: 0, failed: [], arrivals: [], kept: [] };
  try {
    const inboxes = folders.filter((f) => f.role === "inbox");
    if (inboxes.length === 0) return null;
    const ids = inboxes.map((f) => f.id);
    // Boîte inchangée depuis le passage précédent : ni relue, ni rehachée (audit P8).
    // Boîtes synchronisées à l'instant par la liste affichée : lues dans le cache (lot RC2).
    const synced = await freshLists(ids, knownRevisions(inboxLists, ids));
    const { lists } = applySync(inboxLists, synced);
    const marks = loadMarks();
    const legacy = loadDone();
    let dirty = false;
    const moved = loadMoved();
    for (const [i, r] of synced.entries()) {
      if (r.error) continue;
      const folder = inboxes.find((f) => f.id === r.folderId);
      if (!folder) continue;
      const messages = lists[i] ?? [];
      const validity = r.uidValidity ?? null;
      // Liste « examinés » d'une version précédente : convertie une fois en repère.
      const old = legacy[folder.id];
      if (old) {
        marks[folder.id] = markFromLegacy(messages, old, validity);
        delete legacy[folder.id];
        dirty = true;
      }
      const mark = marks[folder.id];
      // Première rencontre, ou boîte renumérotée par le serveur : les messages
      // présents sont seulement notés (les règles ne s'appliquent qu'aux arrivées).
      if (!mark || mark.validity !== validity) {
        marks[folder.id] = { validity, maxUid: maxUid(messages, 0), retry: [] };
        dirty = true;
        continue;
      }
      if (r.messages === null && !old && mark.retry.length === 0) continue;
      const retry = new Set(mark.retry);
      const isNew = (m: MessageSummary) => !!m.uid && (m.uid > mark.maxUid || retry.has(m.uid));
      const isMoved = (m: MessageSummary) => moved[messageKey(m)] !== undefined;
      const arrived = messages.filter(isNew);
      // Message reclassé ici par une règle (depuis une autre boîte) : pas
      // reclassé une seconde fois, mais annoncé s'il arrive non lu (n° 50).
      total.arrivals.push(...arrived.filter((m) => isMoved(m) && !m.flags.seen));
      const fresh = arrived.filter((m) => !isMoved(m));
      let skipped = new Set<number>();
      if (fresh.length > 0) {
        const report = await applyRules(fresh, folder, rules);
        total.matched += report.matched;
        total.moved += report.moved;
        total.failed.push(...report.failed);
        skipped = new Set(report.skipped ?? []);
        // Un message à retenter sera annoncé au passage où les règles l'auront vu.
        const handled = new Set(report.handled ?? []);
        const kept = fresh.filter((m) => !handled.has(m.id) && !skipped.has(m.id));
        total.kept.push(...kept);
        total.arrivals.push(...kept.filter((m) => !m.flags.seen));
      }
      // Repère avancé jusqu'au plus grand UID vu ; seuls les messages à retenter
      // restent en dessous (aucune liste qui grossit avec la boîte, relecture F3).
      const next: InboxMark = {
        validity,
        maxUid: maxUid(messages, mark.maxUid),
        retry: fresh.filter((m) => skipped.has(m.id) && m.uid).map((m) => m.uid ?? 0),
      };
      if (next.maxUid !== mark.maxUid || next.retry.join() !== mark.retry.join()) {
        marks[folder.id] = next;
        dirty = true;
      }
      // Messages à retenter : la boîte sera relue au passage suivant, même inchangée.
      if (next.retry.length > 0) inboxLists.delete(folder.id);
    }
    if (dirty) {
      saveMarks(marks);
      saveDone(legacy);
    }
    return total;
  } catch {
    // Passage interrompu : tout sera relu au suivant.
    inboxLists.clear();
    return null;
  } finally {
    running = false;
  }
}

/**
 * Notification du bureau pour les nouveaux messages restés dans les boîtes de
 * réception, une par compte : expéditeur et objet pour un message seul, le
 * nombre au-delà. Le backend additionne les messages tant que la
 * notification du compte reste affichée (lots M1 et P).
 */
export function announceArrivals(arrivals: MessageSummary[], accounts: { id: string; name: string }[]) {
  const byAccount = new Map<string, MessageSummary[]>();
  for (const m of arrivals) byAccount.set(m.accountId, [...(byAccount.get(m.accountId) ?? []), m]);
  for (const [accountId, list] of byAccount) {
    const name = accounts.find((a) => a.id === accountId)?.name ?? accountId;
    const first = list[0];
    const summary = first.fromName || first.fromEmail || t("Nouveau message");
    const body = `${first.subject.trim() || t("(sans objet)")}\n${name}`;
    announced.add(list);
    // Clic sur la notification d'un message seul : ce message (lot IF7b).
    api.notifyNewMail(accountId, list.length, summary, body, name, { kind: "message", id: first.id, folder: first.folderId }).catch(() => {
      // notification du bureau indisponible : la liste des messages suffit
    });
  }
}

/**
 * Messages annoncés par une notification du bureau et pas encore lus, par
 * compte (lot IF7b) : quand il n'en reste aucun pour un compte, sa
 * notification n'a plus d'objet et peut être retirée.
 */
export class Announced {
  /** Par compte : dossier de chaque message annoncé. */
  private readonly pending = new Map<string, Map<number, string>>();

  add(arrivals: MessageSummary[]): void {
    for (const m of arrivals) {
      const ids = this.pending.get(m.accountId) ?? new Map<number, string>();
      ids.set(m.id, m.folderId);
      this.pending.set(m.accountId, ids);
    }
  }

  /** Dossiers où il reste des messages annoncés. */
  folders(): string[] {
    return [...new Set([...this.pending.values()].flatMap((ids) => [...ids.values()]))];
  }

  /**
   * Messages lus, supprimés ou déplacés ici : oubliés. Rend les comptes qui
   * n'ont plus aucun message annoncé en attente.
   */
  forget(ids: Iterable<number>): string[] {
    const gone = new Set(ids);
    const done: string[] = [];
    for (const [account, pending] of this.pending) {
      for (const id of [...pending.keys()]) if (gone.has(id)) pending.delete(id);
      if (pending.size === 0) {
        this.pending.delete(account);
        done.push(account);
      }
    }
    return done;
  }

  /**
   * Contenu relu de `folder` : les messages annoncés de ce dossier qui n'y
   * sont plus, ou qui y sont lus (ici ou ailleurs), sont oubliés. Rend les
   * comptes qui n'ont plus rien en attente.
   */
  settle(folder: string, listed: MessageSummary[]): string[] {
    const unread = new Set(listed.filter((m) => !m.flags.seen).map((m) => m.id));
    const gone: number[] = [];
    for (const pending of this.pending.values()) {
      for (const [id, where] of pending) if (where === folder && !unread.has(id)) gone.push(id);
    }
    return gone.length > 0 ? this.forget(gone) : [];
  }
}

const announced = new Announced();

function dismiss(accounts: string[]): void {
  for (const account of accounts) {
    api.dismissNewMail(account).catch(() => {
      // notification déjà fermée, ou bureau sans service de notifications
    });
  }
}

/** Messages lus, supprimés ou déplacés dans l'application : notification retirée si elle n'annonce plus rien. */
export function announcedSeen(ids: number[]): void {
  dismiss(announced.forget(ids));
}

/**
 * Après une synchronisation : relit dans le cache les dossiers qui ont des
 * messages annoncés, et retire la notification des comptes dont tous les
 * messages ont été lus ailleurs ou ont quitté la boîte. Rien à lire tant
 * qu'aucune notification n'est en attente.
 */
export async function settleAnnounced(): Promise<void> {
  for (const folder of announced.folders()) {
    try {
      dismiss(announced.settle(folder, await api.listMessages(folder)));
    } catch {
      // cache illisible : nouvelle tentative à la synchronisation suivante
    }
  }
}

/** « Appliquer maintenant » : toutes les règles actives, sur tout un dossier. */
export async function runRulesOnFolder(folder: Folder, rules = loadRules()): Promise<RulesReport> {
  const messages = await api.syncMessages(folder.id).catch(() => api.listMessages(folder.id));
  return applyRules(messages, folder, rules);
}

/** Libellé d'un dossier, compte compris : « Perso › Factures › 2026 ». */
export function folderLabel(f: Folder, folders: Folder[], accountName: (id: string) => string): string {
  const names: string[] = [];
  let cur: Folder | undefined = f;
  for (let i = 0; cur && i < 20; i++) {
    names.unshift(cur.name);
    const parent: string | null = cur.parentId;
    cur = parent ? folders.find((x) => x.id === parent) : undefined;
  }
  return `${accountName(f.accountId)} › ${names.join(" › ")}`;
}
