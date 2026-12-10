// Thème choisi (lot IFT) : Classique, Graphite ou Brume. Module sans dépendance,
// lu par l'interface, par le corps des messages et par la fenêtre d'aperçu.
// Les couleurs et la police de chaque thème sont dans `theme.ts`.
import { useSyncExternalStore } from "react";

export type ThemeName = "classic" | "graphite" | "mist";

/** Thèmes proposés, dans l'ordre des Paramètres : Classique, Graphite, Brume. */
export const THEME_NAMES: readonly ThemeName[] = ["classic", "graphite", "mist"];

export const THEME_NAME_KEY = "librix.themeName";

/** Valeur enregistrée → thème ; Classique pour une valeur absente ou inconnue. */
export function parseThemeName(saved: string | null | undefined): ThemeName {
  return saved === "graphite" || saved === "mist" ? saved : "classic";
}

function stored(): ThemeName {
  try {
    return parseThemeName(localStorage.getItem(THEME_NAME_KEY));
  } catch {
    return "classic";
  }
}

let current: ThemeName | null = null;
const listeners = new Set<() => void>();

/** Thème choisi dans Paramètres › Général. */
export function themeName(): ThemeName {
  current ??= stored();
  return current;
}

/** Change de thème : effet immédiat dans la fenêtre, choix mémorisé. */
export function setThemeName(name: ThemeName): void {
  current = name;
  try {
    localStorage.setItem(THEME_NAME_KEY, name);
  } catch {
    // choix valable pour cette session
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Thème choisi, suivi : le composant est redessiné quand il change. */
export function useThemeName(): ThemeName {
  return useSyncExternalStore(subscribe, themeName);
}

/** Couleurs par défaut du corps d'un message : celles de la surface de lecture du thème. */
export interface BodyColors {
  text: string;
  background: string;
  link: string;
}

const BODY: Record<ThemeName, { light: BodyColors; dark: BodyColors }> = {
  classic: {
    light: { text: "#242424", background: "#fff", link: "#1a76c7" },
    dark: { text: "#e4e6eb", background: "#1d1e22", link: "#6cb1ef" },
  },
  graphite: {
    light: { text: "#15181c", background: "#fff", link: "#0b5cad" },
    dark: { text: "#ececed", background: "#202124", link: "#8ab8f0" },
  },
  mist: {
    light: { text: "#14263a", background: "#fff", link: "#1565c0" },
    dark: { text: "#e8f0f8", background: "#18283a", link: "#8cc8ff" },
  },
};

export function bodyColors(name: ThemeName, dark: boolean): BodyColors {
  return BODY[name][dark ? "dark" : "light"];
}
