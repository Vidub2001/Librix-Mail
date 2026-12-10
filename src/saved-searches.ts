// Dossiers de recherche (lot DR) : recherches enregistrées depuis la barre de
// recherche, relancées à l'ouverture. La syntaxe reste celle de la barre
// (`de:`, `étiquette:`, `est:non-lu`, `avec:pièce-jointe`, dates). Elles sont
// gardées dans le cache chiffré (`librix.searches`, comme les règles : elles
// contiennent souvent des adresses), et reprises par les sauvegardes.
import { useEffect, useState } from "react";
import { t } from "./i18n";
import { secureStore } from "./secure-store";
import { randomId } from "./text";
import type { MessageSummary } from "./types";

export const SEARCHES_KEY = "librix.searches";
/** Recherches enregistrées, au plus. */
export const MAX_SAVED_SEARCHES = 30;
/** Longueurs gardées du nom et de la recherche. */
const MAX_NAME = 80;
const MAX_QUERY = 500;
const CHANGED = "librix-searches";

export interface SavedSearch {
  id: string;
  name: string;
  query: string;
  /** Compte où chercher ; `null` : toutes les boîtes. */
  accountId: string | null;
}

/** Identifiant de l'entrée du volet des dossiers (pas un dossier d'un compte). */
export const SEARCH_PREFIX = "search:";
export const searchEntryId = (s: SavedSearch): string => `${SEARCH_PREFIX}${s.id}`;

/** Recherche enregistrée d'une entrée du volet des dossiers. */
export function searchOfEntry(list: readonly SavedSearch[], entryId: string | null): SavedSearch | undefined {
  if (!entryId?.startsWith(SEARCH_PREFIX)) return undefined;
  const id = entryId.slice(SEARCH_PREFIX.length);
  return list.find((s) => s.id === id);
}

/** Liste lue telle qu'enregistrée : entrées mal formées écartées, longueurs et nombre bornés. */
export function parseSearches(raw: string | null): SavedSearch[] {
  let data: unknown;
  try {
    data = JSON.parse(raw ?? "[]");
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  const out: SavedSearch[] = [];
  for (const item of data as Record<string, unknown>[]) {
    if (!item || typeof item.id !== "string" || typeof item.name !== "string" || typeof item.query !== "string") continue;
    const name = item.name.trim().slice(0, MAX_NAME);
    const query = item.query.trim().slice(0, MAX_QUERY);
    if (!item.id || !name || !query || out.some((s) => s.id === item.id)) continue;
    out.push({ id: item.id, name, query, accountId: typeof item.accountId === "string" && item.accountId ? item.accountId : null });
    if (out.length === MAX_SAVED_SEARCHES) break;
  }
  return out;
}

const sameName = (a: string, b: string) => a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();

/** Vérifie un nom ; rend le message d'erreur à afficher, ou `null`. */
export function nameProblem(list: readonly SavedSearch[], name: string, except?: string): string | null {
  if (!name.trim()) return t("Donnez un nom à la recherche.");
  if (name.trim().length > MAX_NAME) return t("Nom trop long ({max} caractères au plus).", { max: MAX_NAME });
  if (list.some((s) => s.id !== except && sameName(s.name, name))) return t("Une recherche enregistrée porte déjà ce nom.");
  return null;
}

/**
 * Ajoute une recherche ; rejette (message à afficher) si la liste est pleine,
 * le nom pris ou vide, ou la recherche vide.
 */
export function addSearch(list: readonly SavedSearch[], entry: Omit<SavedSearch, "id">, id = randomId(8)): SavedSearch[] {
  if (list.length >= MAX_SAVED_SEARCHES) throw t("{max} recherches enregistrées au plus : supprimez-en une d'abord.", { max: MAX_SAVED_SEARCHES });
  const problem = nameProblem(list, entry.name);
  if (problem) throw problem;
  const query = entry.query.trim();
  if (!query) throw t("La recherche est vide.");
  if (query.length > MAX_QUERY) throw t("Recherche trop longue ({max} caractères au plus).", { max: MAX_QUERY });
  return [...list, { id, name: entry.name.trim(), query, accountId: entry.accountId }];
}

/** Renomme une recherche ; rejette si le nom est pris ou vide. */
export function renameSearch(list: readonly SavedSearch[], id: string, name: string): SavedSearch[] {
  const problem = nameProblem(list, name, id);
  if (problem) throw problem;
  return list.map((s) => (s.id === id ? { ...s, name: name.trim() } : s));
}

export const removeSearch = (list: readonly SavedSearch[], id: string): SavedSearch[] => list.filter((s) => s.id !== id);

/**
 * « Annuler » après une suppression (lot IF3) : la recherche retrouve sa place.
 * Liste inchangée si elle y est déjà, si son nom a été repris entre-temps ou
 * si la liste est pleine.
 */
export function restoreSearch(list: readonly SavedSearch[], removed: SavedSearch, index: number): SavedSearch[] {
  if (list.some((s) => s.id === removed.id) || list.length >= MAX_SAVED_SEARCHES || nameProblem(list, removed.name) !== null) return [...list];
  const at = Math.max(0, Math.min(index, list.length));
  return [...list.slice(0, at), removed, ...list.slice(at)];
}

/** Résultats limités au compte de la recherche (toutes les boîtes : tout). */
export function inScope<T extends Pick<MessageSummary, "accountId">>(results: readonly T[], accountId: string | null): T[] {
  return accountId === null ? [...results] : results.filter((m) => m.accountId === accountId);
}

export function loadSearches(): SavedSearch[] {
  try {
    return parseSearches(secureStore.getItem(SEARCHES_KEY));
  } catch {
    return [];
  }
}

export function saveSearches(list: readonly SavedSearch[]) {
  try {
    secureStore.setItem(SEARCHES_KEY, JSON.stringify(list));
  } catch {
    // stockage indisponible : la liste vaut jusqu'à la fermeture
  }
  window.dispatchEvent(new Event(CHANGED));
}

/** Recherches enregistrées, à jour quand elles changent (Paramètres, restauration). */
export function useSavedSearches(): SavedSearch[] {
  const [list, setList] = useState(loadSearches);
  useEffect(() => {
    const reload = () => setList(loadSearches());
    window.addEventListener(CHANGED, reload);
    window.addEventListener("storage", reload);
    return () => {
      window.removeEventListener(CHANGED, reload);
      window.removeEventListener("storage", reload);
    };
  }, []);
  return list;
}
