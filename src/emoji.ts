// Émoticônes du sélecteur de la rédaction (lot EM1) : données Unicode (CLDR)
// du paquet emojibase-data, embarquées dans l'application et chargées à la
// première ouverture du sélecteur, seulement pour la langue de l'interface
// (et l'anglais, pour chercher aussi par les noms anglais). Aucune requête
// réseau, aucune image : la police d'émoticônes du système les dessine.
import type { CompactEmoji, MessagesDataset } from "emojibase";
import { lang, type Lang } from "./i18n";

/** Une émoticône du sélecteur. */
export interface EmojiEntry {
  unicode: string;
  /** Nom dans la langue de l'interface (lu par les lecteurs d'écran). */
  label: string;
  group: number;
  /** Variantes de couleur de peau, de la plus claire (1) à la plus foncée (5). */
  skins?: Record<number, string>;
  /** Nom et mots-clés, en minuscules et sans accents, dans les langues chargées. */
  words: string;
}

export interface EmojiGroup {
  id: number;
  label: string;
}

export interface EmojiData {
  emojis: EmojiEntry[];
  groups: EmojiGroup[];
  /** Noms des couleurs de peau, de la plus claire (1) à la plus foncée (5). */
  skinTones: string[];
}

/** Groupe des composants (couleurs de peau, cheveux seuls) : pas proposé. */
const COMPONENT_GROUP = 2;

/** Modificateurs de couleur de peau (Fitzpatrick), dans l'ordre des teintes 1 à 5. */
const TONES = ["1F3FB", "1F3FC", "1F3FD", "1F3FE", "1F3FF"];
const TONE_KEYS = ["light", "medium-light", "medium", "medium-dark", "dark"];

type Dataset = [{ default: CompactEmoji[] }, { default: MessagesDataset }];

const LOADERS: Record<Lang, () => Promise<Dataset>> = {
  fr: () => Promise.all([import("emojibase-data/fr/compact.json"), import("emojibase-data/fr/messages.json")]),
  en: () => Promise.all([import("emojibase-data/en/compact.json"), import("emojibase-data/en/messages.json")]),
  es: () => Promise.all([import("emojibase-data/es/compact.json"), import("emojibase-data/es/messages.json")]),
};

/** Texte comparable : minuscules, sans accents. */
export function fold(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

/** Teinte (1 à 5) d'une variante dont tous les modificateurs sont les mêmes ; 0 sinon. */
function toneOf(hexcode: string): number {
  const found = hexcode.split("-").filter((part) => TONES.includes(part));
  if (found.length === 0 || found.some((part) => part !== found[0])) return 0;
  return TONES.indexOf(found[0]) + 1;
}

function words(e: CompactEmoji): string {
  return fold([e.label, ...(e.tags ?? [])].join(" "));
}

let loaded: Promise<EmojiData> | null = null;

/** Émoticônes et groupes, chargés une fois par fenêtre. */
export function loadEmojis(): Promise<EmojiData> {
  loaded ??= build(lang()).catch((e: unknown) => {
    loaded = null;
    throw e;
  });
  return loaded;
}

async function build(language: Lang): Promise<EmojiData> {
  const [[{ default: list }, { default: messages }], english] = await Promise.all([
    LOADERS[language](),
    language === "en" ? Promise.resolve(null) : LOADERS.en(),
  ]);
  return buildEmojiData(list, messages, english?.[0].default ?? []);
}

/**
 * Émoticônes du sélecteur tirées des données d'une langue (`list`,
 * `messages`), avec les noms anglais (`english`) pour la recherche :
 * composants écartés, ordre d'Unicode, variantes de couleur de peau.
 */
export function buildEmojiData(list: CompactEmoji[], messages: MessagesDataset, english: CompactEmoji[]): EmojiData {
  // Noms anglais aussi cherchés, par code de l'émoticône.
  const englishWords = new Map<string, string>();
  for (const e of english) englishWords.set(e.hexcode, words(e));
  const emojis: EmojiEntry[] = list
    .filter((e) => e.group !== undefined && e.group !== COMPONENT_GROUP)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .map((e) => {
      const skins: Record<number, string> = {};
      for (const s of e.skins ?? []) {
        const tone = toneOf(s.hexcode);
        if (tone > 0 && !(tone in skins)) skins[tone] = s.unicode;
      }
      return {
        unicode: e.unicode,
        label: e.label,
        group: e.group ?? 0,
        skins: Object.keys(skins).length > 0 ? skins : undefined,
        words: `${words(e)} ${englishWords.get(e.hexcode) ?? ""}`,
      };
    });
  const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  const groups = messages.groups.filter((g) => g.order !== COMPONENT_GROUP).map((g) => ({ id: g.order, label: capital(g.message) }));
  const skinTones = TONE_KEYS.map((key) => capital(messages.skinTones.find((s) => s.key === key)?.message ?? key));
  return { emojis, groups, skinTones };
}

/** Émoticônes dont le nom ou un mot-clé contient chacun des mots de `query`. */
export function searchEmojis(emojis: EmojiEntry[], query: string, limit = 144): EmojiEntry[] {
  const parts = fold(query).split(/\s+/).filter(Boolean);
  if (parts.length === 0) return [];
  const found: EmojiEntry[] = [];
  for (const e of emojis) {
    if (parts.every((p) => e.words.includes(p))) {
      found.push(e);
      if (found.length >= limit) break;
    }
  }
  return found;
}

/** Émoticône à insérer, dans la couleur de peau choisie si elle existe (0 : jaune, par défaut). */
export function withTone(e: EmojiEntry, tone: number): string {
  return (tone > 0 && e.skins?.[tone]) || e.unicode;
}

const RECENT_KEY = "librix.emoji.recent";
const TONE_KEY = "librix.emoji.tone";
const RECENT_MAX = 27;

/** Émoticônes insérées récemment, la plus récente d'abord. */
export function recentEmojis(): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string").slice(0, RECENT_MAX) : [];
  } catch {
    return [];
  }
}

export function rememberEmoji(emoji: string): void {
  try {
    const list = [emoji, ...recentEmojis().filter((x) => x !== emoji)].slice(0, RECENT_MAX);
    localStorage.setItem(RECENT_KEY, JSON.stringify(list));
  } catch {
    // stockage indisponible : pas de récentes
  }
}

export function savedTone(): number {
  try {
    const n = Number(localStorage.getItem(TONE_KEY) ?? 0);
    return Number.isInteger(n) && n >= 0 && n <= 5 ? n : 0;
  } catch {
    return 0;
  }
}

export function saveTone(tone: number): void {
  try {
    localStorage.setItem(TONE_KEY, String(tone));
  } catch {
    // stockage indisponible : teinte non gardée
  }
}
