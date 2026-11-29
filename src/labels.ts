// Étiquettes des messages (lot ET) : mots-clés IMAP rangés sur le serveur,
// lus aussi par Thunderbird. Les cinq de Thunderbird (`$label1` à `$label5`)
// existent d'office ; l'utilisateur peut les renommer, en changer la couleur
// et en créer d'autres. Un mot-clé posé par un autre logiciel, sans
// définition ici, est montré sous son propre nom, en gris.
import { t } from "./i18n";

/** Définition enregistrée d'une étiquette (Paramètres › Étiquettes). */
export interface LabelDef {
  /** Mot-clé IMAP (`$label1`, `devis`, `&AOk-t&AOk-`) ; casse ignorée, sauf pour relire l'UTF-7. */
  key: string;
  /** Nom choisi ; vide pour une étiquette de Thunderbird : son nom par défaut, traduit. */
  name: string;
  /** Couleur, `#rrggbb`. */
  color: string;
}

/** Étiquette prête à afficher. */
export interface LabelView {
  key: string;
  name: string;
  color: string;
  /** Étiquette de Thunderbird (`$label1` à `$label5`) : ni supprimable ni renommable en mot-clé. */
  builtin: boolean;
  /** Mot-clé trouvé sur un message, sans définition ici. */
  unknown?: boolean;
}

/** Nombre maximal d'étiquettes définies (les cinq de Thunderbird comprises). */
export const MAX_LABELS = 30;

/** Couleur des mots-clés sans définition. */
export const UNKNOWN_COLOR = "#8a8886";

/** Couleurs proposées (celles de Thunderbird d'abord). */
export const LABEL_COLORS = ["#ff0000", "#ff9900", "#009900", "#3333ff", "#993399", "#0f6cbd", "#038387", "#ca5010", "#c4314b", "#5c2e91", "#498205", "#8a8886"];

const BUILTIN: { key: string; color: string; name: () => string }[] = [
  { key: "$label1", color: "#ff0000", name: () => t("Important") },
  { key: "$label2", color: "#ff9900", name: () => t("Travail") },
  { key: "$label3", color: "#009900", name: () => t("Personnel") },
  { key: "$label4", color: "#3333ff", name: () => t("À faire") },
  { key: "$label5", color: "#993399", name: () => t("Plus tard") },
];

/** Définitions par défaut : les cinq de Thunderbird, sous leur nom traduit. */
export const DEFAULT_LABELS: LabelDef[] = BUILTIN.map((b) => ({ key: b.key, name: "", color: b.color }));

/**
 * Mots-clés jamais montrés comme étiquettes : marques d'autres logiciels
 * (transféré, accusé de lecture envoyé, indésirable…) et celles de Librix Mail.
 */
const HIDDEN = new Set([
  "$forwarded",
  "forwarded",
  "$redirected",
  "redirected",
  "$mdnsent",
  "$junk",
  "junk",
  "$notjunk",
  "notjunk",
  "nonjunk",
  "$autojunk",
  "$autonotjunk",
  "$phishing",
  "$notphishing",
  "$isphishing",
  "$submitpending",
  "$submitted",
  "$hasattachment",
  "$hasnoattachment",
  "$muted",
  "$signed",
  "$encrypted",
]);

/** Mot-clé à ne pas montrer comme étiquette. */
export function isHiddenKeyword(key: string): boolean {
  const k = key.toLowerCase();
  return HIDDEN.has(k) || k.startsWith("$mailflagbit") || k.startsWith("$librix");
}

/** Base64 sans le bourrage `=` final (boucle : pas d'expression à retour arrière). */
function withoutPadding(b64: string): string {
  let end = b64.length;
  while (end > 0 && b64[end - 1] === "=") end--;
  return b64.slice(0, end);
}

/** UTF-7 modifié des noms IMAP (RFC 3501, § 5.1.3), utilisé par Thunderbird pour les mots-clés. */
export function utf7Encode(text: string): string {
  let out = "";
  let pending: number[] = [];
  const flush = () => {
    if (pending.length === 0) return;
    const bytes = pending.flatMap((u) => [u >> 8, u & 255]);
    out += `&${withoutPadding(btoa(String.fromCharCode(...bytes))).replace(/\//g, ",")}-`;
    pending = [];
  };
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c >= 0x20 && c <= 0x7e) {
      flush();
      out += c === 0x26 ? "&-" : text[i];
    } else {
      pending.push(c);
    }
  }
  flush();
  return out;
}

/**
 * Inverse d'`utf7Encode` ; un passage illisible reste tel quel. Passage
 * limité à l'alphabet du base64 modifié (sans `&`) : chaque caractère n'est
 * lu qu'une fois, même dans un mot-clé plein de `&` sans `-`.
 */
export function utf7Decode(text: string): string {
  return text.replace(/&([A-Za-z0-9+,]*)-/g, (whole, b64: string) => {
    if (b64 === "") return "&";
    try {
      const raw = atob(b64.replace(/,/g, "/") + "===".slice((b64.length + 3) % 4));
      let s = "";
      for (let i = 0; i + 1 < raw.length; i += 2) s += String.fromCharCode((raw.charCodeAt(i) << 8) | raw.charCodeAt(i + 1));
      return s;
    } catch {
      return whole;
    }
  });
}

/** Longueur maximale d'un mot-clé (la même que le backend). */
const MAX_KEY = 64;

/**
 * Mot-clé d'une nouvelle étiquette, comme Thunderbird : nom en minuscules,
 * en UTF-7 modifié, caractères interdits remplacés par « _ » ; une lettre
 * ajoutée s'il est déjà pris.
 */
export function keywordFor(name: string, taken: Iterable<string>): string {
  const used = new Set([...taken].map((k) => k.toLowerCase()));
  const encoded = utf7Encode(name.trim().toLowerCase()).replace(/[^\x21-\x7e]|[(){%*"\\\]]/g, "_");
  const base = cutKey(encoded, MAX_KEY - 2) || "_";
  let key = base;
  for (let n = 0; used.has(key.toLowerCase()); n++) {
    // Suffixe compris, le mot-clé reste sous la limite du backend (audit 0.5.0).
    const suffix = `${String.fromCharCode(97 + (n % 26))}${n >= 26 ? Math.floor(n / 26) : ""}`;
    key = `${cutKey(base, MAX_KEY - suffix.length)}${suffix}`;
  }
  return key;
}

/**
 * `text` coupé à `max` caractères, jamais au milieu d'un passage UTF-7
 * (`&…-`) : un passage entamé est retiré en entier (audit 0.5.0).
 */
function cutKey(text: string, max: number): string {
  const cut = text.slice(0, max);
  const open = cut.lastIndexOf("&");
  return open >= 0 && !cut.includes("-", open) ? cut.slice(0, open) : cut;
}

/** Les définitions, mises en forme : nom traduit des étiquettes de Thunderbird. */
export function labelViews(defs: readonly LabelDef[]): LabelView[] {
  const list = defs.length > 0 ? defs : DEFAULT_LABELS;
  return list.map((d) => {
    const builtin = BUILTIN.find((b) => b.key === d.key);
    return { key: d.key, name: d.name.trim() || (builtin ? builtin.name() : utf7Decode(d.key)), color: d.color, builtin: !!builtin };
  });
}

/**
 * Étiquettes d'un message, dans l'ordre des définitions, puis les mots-clés
 * inconnus (sous leur propre nom, en gris), sans les marques cachées.
 */
export function labelsOf(keywords: readonly string[] | undefined, views: readonly LabelView[]): LabelView[] {
  if (!keywords || keywords.length === 0) return [];
  const own = new Set(keywords.map((k) => k.toLowerCase()));
  const known = views.filter((v) => own.has(v.key.toLowerCase()));
  const defined = new Set(views.map((v) => v.key.toLowerCase()));
  const seen = new Set<string>();
  const others = keywords
    .filter((k) => {
      const low = k.toLowerCase();
      if (defined.has(low) || isHiddenKeyword(k) || seen.has(low)) return false;
      seen.add(low);
      return true;
    })
    .map((k) => ({ key: k, name: utf7Decode(k), color: UNKNOWN_COLOR, builtin: false, unknown: true }));
  return [...known, ...others];
}

/**
 * Recherche : `étiquette:Travail` (ou `label:`, `tag:`) devient
 * `étiquette:$label2`, le mot-clé que le backend cherche. Un nom entre
 * guillemets peut contenir des espaces ; un nom inconnu passe tel quel
 * (le backend l'accepte s'il a la forme d'un mot-clé).
 */
export function labelSearch(text: string, views: readonly LabelView[]): string {
  const byName = new Map(views.map((v) => [v.name.toLowerCase(), v.key]));
  return text.replace(
    // Espaces autour d'un nom entre chevrons retirés par `trim` : pas de `\s*`
    // autour d'un groupe paresseux, qui revenait en arrière (SonarQube S8786).
    /(^|\s)(étiquette|etiquette|label|tag):(?:"([^"]*)"|«([^»]*)»|(\S+))/giu,
    (whole, lead: string, key: string, quoted?: string, french?: string, bare?: string) => {
      const name = (quoted ?? french ?? bare ?? "").trim();
      const found = byName.get(name.toLowerCase()) ?? views.find((v) => v.key.toLowerCase() === name.toLowerCase())?.key;
      return found ? `${lead}${key}:${found}` : whole;
    },
  );
}
