// Thèmes Librix Mail (docs/CHARTE.md) : Classique (bleu du logo), Graphite et
// Brume (lot IFT), chacun en clair et en sombre. Un thème règle les jetons de
// la bibliothèque : couleurs et arrondis ; la police est celle du système
// dans les trois thèmes. Ce que les jetons ne portent
// pas (forme des avatars, module actif) est dans `styles.css`, sous
// `:root[data-lx-theme]`.
import { createDarkTheme, createLightTheme, type BrandVariants, type Theme } from "@fluentui/react-components";
import { useEffect, useState } from "react";
import { setThemeName, useThemeName, type ThemeName } from "./theme-names";

/** Nuancier construit autour du bleu du logo (#1e88e5, rang 80). */
const librix: BrandVariants = {
  10: "#030812",
  20: "#061a30",
  30: "#0a2c4e",
  40: "#0e3f6c",
  50: "#12518b",
  60: "#1663a9",
  70: "#1a76c7",
  80: "#1e88e5",
  90: "#3896e8",
  100: "#52a3ec",
  110: "#6cb1ef",
  120: "#86bef2",
  130: "#9fccf5",
  140: "#b9daf8",
  150: "#d3e7fc",
  160: "#edf5ff",
};

export const lightTheme: Theme = {
  ...createLightTheme(librix),
  // Bouton principal (docs/CHARTE.md) : le bleu du logo (rang 80) sous un texte
  // blanc ne donne que 3,7:1 ; le rang 70 donne 4,7:1.
  colorBrandBackground: librix[70],
  colorBrandBackgroundHover: librix[60],
  colorBrandBackgroundSelected: librix[60],
  // Accent du texte (liens, non-lu, compteur, module actif) : le rang 80 ne
  // donne que 3,7:1 sur blanc ; le rang 60 de la charte donne 6,2:1 (lot IF5).
  colorBrandForeground1: librix[60],
  colorBrandForeground2: librix[50],
  colorBrandForegroundLink: librix[60],
  colorBrandForegroundLinkHover: librix[50],
  colorBrandForegroundLinkPressed: librix[40],
  colorBrandForegroundLinkSelected: librix[60],
  colorNeutralBackground1: "#ffffff",
  colorNeutralBackground2: "#f6f7f9",
  colorNeutralBackground3: "#eceff3",
  colorNeutralBackground1Hover: "#f3f5f8",
  colorNeutralBackground1Selected: "#e7f1fc",
  colorSubtleBackgroundHover: "#eaedf1",
  colorNeutralStroke2: "#e1e4e8",
  colorNeutralStroke3: "#eceef1",
};

/** Sombre façon maquette : gris anthracite, accents bleus. */
export const darkTheme: Theme = {
  ...createDarkTheme(librix),
  // Bouton principal : déjà au rang 70 en sombre ; son survol passait au rang 80
  // (3,7:1 sous un texte blanc), ramené au rang 60.
  colorBrandBackgroundHover: librix[60],
  colorBrandForeground1: librix[110],
  colorBrandForeground2: librix[120],
  colorBrandForegroundLink: librix[110],
  colorNeutralBackground1: "#1d1e22",
  colorNeutralBackground2: "#18191c",
  colorNeutralBackground3: "#121316",
  colorNeutralBackground1Hover: "#25272c",
  colorNeutralBackground1Selected: "#262b34",
  colorSubtleBackgroundHover: "#2a2c31",
  colorSubtleBackgroundPressed: "#303238",
  colorNeutralStroke2: "#2c2e33",
  colorNeutralStroke3: "#25272b",
  colorNeutralForeground2: "#c5c7cc",
  colorNeutralForeground3: "#9a9da4",
};

/** Nuancier de Graphite, autour de son bleu d'accent (#0b5cad, rang 80). */
const graphite: BrandVariants = {
  10: "#010911",
  20: "#031528",
  30: "#04213e",
  40: "#052d54",
  50: "#07396a",
  60: "#084481",
  70: "#0a5097",
  80: "#0b5cad",
  90: "#276fb6",
  100: "#4381c0",
  110: "#5f94c9",
  120: "#7ba7d3",
  130: "#97badc",
  140: "#b3cce6",
  150: "#cfdfef",
  160: "#ebf2f8",
};

/** Nuancier de Brume, autour de son bleu (#1565c0, rang 80). */
const mist: BrandVariants = {
  10: "#020a13",
  20: "#05172c",
  30: "#072445",
  40: "#0a315d",
  50: "#0d3e76",
  60: "#104b8f",
  70: "#1258a7",
  80: "#1565c0",
  90: "#3077c7",
  100: "#4b88ce",
  110: "#669ad6",
  120: "#81acdd",
  130: "#9cbee4",
  140: "#b6cfeb",
  150: "#d1e1f3",
  160: "#ecf3fa",
};

/** Graphite : angles presque droits ; police du système, comme Classique. */
const graphiteShape = {
  borderRadiusSmall: "2px",
  borderRadiusMedium: "3px",
  borderRadiusLarge: "3px",
  borderRadiusXLarge: "4px",
};

/** Brume : angles très arrondis ; police du système, comme Classique. */
const mistShape = {
  borderRadiusSmall: "6px",
  borderRadiusMedium: "12px",
  borderRadiusLarge: "14px",
  borderRadiusXLarge: "16px",
};

/** Graphite clair : gris neutres, bouton principal encre, accent bleu. */
const graphiteLight: Theme = {
  ...createLightTheme(graphite),
  ...graphiteShape,
  // Bouton principal : encre sous un texte blanc (18:1).
  colorBrandBackground: "#111418",
  colorBrandBackgroundHover: "#2a2e34",
  colorBrandBackgroundPressed: "#000000",
  colorBrandBackgroundSelected: "#2a2e34",
  colorNeutralBackground1: "#ffffff",
  colorNeutralBackground2: "#ecece9",
  colorNeutralBackground3: "#e4e4e1",
  colorNeutralBackground1Hover: "#f3f3f1",
  colorNeutralBackground1Selected: "#e2ecf7",
  colorSubtleBackgroundHover: "#dededa",
  colorSubtleBackgroundPressed: "#d2d2ce",
  colorNeutralStroke1: "#c4c4bf",
  colorNeutralStroke2: "#d2d2ce",
  colorNeutralStroke3: "#e4e4e1",
  colorNeutralForeground1: "#15181c",
  colorNeutralForeground2: "#3a3d42",
  colorNeutralForeground3: "#53575d",
};

/** Graphite sombre : bouton principal clair sous un texte encre (15:1). */
const graphiteDark: Theme = {
  ...createDarkTheme(graphite),
  ...graphiteShape,
  colorBrandBackground: "#ececed",
  colorBrandBackgroundHover: "#ffffff",
  colorBrandBackgroundPressed: "#d5d6d8",
  colorBrandBackgroundSelected: "#ffffff",
  colorNeutralForegroundOnBrand: "#151618",
  colorBrandForeground1: "#8ab8f0",
  colorBrandForeground2: "#a9cbf4",
  colorBrandForegroundLink: "#8ab8f0",
  colorNeutralBackground1: "#202124",
  colorNeutralBackground2: "#1a1b1e",
  colorNeutralBackground3: "#1c1d20",
  colorNeutralBackground1Hover: "#27282c",
  colorNeutralBackground1Selected: "#263648",
  colorSubtleBackgroundHover: "#2c2e33",
  colorSubtleBackgroundPressed: "#33353a",
  colorNeutralStroke2: "#303236",
  colorNeutralStroke3: "#2c2e32",
  colorNeutralForeground1: "#ececed",
  colorNeutralForeground2: "#c9ccd1",
  colorNeutralForeground3: "#a9acb2",
};

/** Brume clair : bleus pâles. */
const mistLight: Theme = {
  ...createLightTheme(mist),
  ...mistShape,
  colorNeutralBackground1: "#ffffff",
  colorNeutralBackground2: "#e6eef7",
  colorNeutralBackground3: "#dfe9f5",
  colorNeutralBackground1Hover: "#f4f8fc",
  colorNeutralBackground1Selected: "#dcebfb",
  colorSubtleBackgroundHover: "#d5e3f3",
  colorSubtleBackgroundPressed: "#c5d5e8",
  colorNeutralStroke1: "#c9d7e7",
  colorNeutralStroke2: "#cddaea",
  colorNeutralStroke3: "#e3eaf3",
  colorNeutralForeground1: "#14263a",
  colorNeutralForeground2: "#2d4560",
  colorNeutralForeground3: "#4b5f76",
};

/** Brume sombre : bleu nuit, bouton principal bleu clair sous un texte bleu nuit (8:1). */
const mistDark: Theme = {
  ...createDarkTheme(mist),
  ...mistShape,
  colorBrandBackground: "#7cc0ff",
  colorBrandBackgroundHover: "#a3d2ff",
  colorBrandBackgroundPressed: "#5fb0f7",
  colorBrandBackgroundSelected: "#a3d2ff",
  colorNeutralForegroundOnBrand: "#06223d",
  colorBrandForeground1: "#8cc8ff",
  colorBrandForeground2: "#a9d6ff",
  colorBrandForegroundLink: "#8cc8ff",
  colorNeutralBackground1: "#18283a",
  colorNeutralBackground2: "#132131",
  colorNeutralBackground3: "#16263a",
  colorNeutralBackground1Hover: "#1e3044",
  colorNeutralBackground1Selected: "#1f3d5c",
  colorSubtleBackgroundHover: "#24384f",
  colorSubtleBackgroundPressed: "#2b4360",
  colorNeutralStroke2: "#25384d",
  colorNeutralStroke3: "#22354a",
  colorNeutralForeground1: "#e8f0f8",
  colorNeutralForeground2: "#c3d2e2",
  colorNeutralForeground3: "#a3b6ca",
};

/**
 * Tailles de texte et hauteurs de ligne de la bibliothèque en unité relative
 * (lot IF5) : elles sont données en pixels, que la taille du texte réglée
 * dans le système n'agrandit pas. 16 px = 1 rem, taille par défaut.
 */
export function relativeText(theme: Theme): Theme {
  const result: Record<string, unknown> = { ...theme };
  for (const [key, value] of Object.entries(theme)) {
    if (!/^(fontSize|lineHeight)/.test(key) || typeof value !== "string") continue;
    const px = /^(\d+(?:\.\d+)?)px$/.exec(value);
    if (px) result[key] = `${Number(px[1]) / 16}rem`;
  }
  return result as Theme;
}

const THEMES: Record<ThemeName, { light: Theme; dark: Theme }> = {
  classic: { light: relativeText(lightTheme), dark: relativeText(darkTheme) },
  graphite: { light: relativeText(graphiteLight), dark: relativeText(graphiteDark) },
  mist: { light: relativeText(mistLight), dark: relativeText(mistDark) },
};

/** Jetons de la bibliothèque pour un thème, en clair ou en sombre. */
export function themeFor(name: ThemeName, dark: boolean): Theme {
  return THEMES[name][dark ? "dark" : "light"];
}

/**
 * Variante « contraste accru » d'un thème (lot IF5), quand le système le
 * demande (`prefers-contrast: more`) : bordures et filets à 3:1 au moins,
 * textes secondaires ramenés aux couleurs de texte principales. Les couleurs
 * du thème restent les siennes ; le mode « contraste élevé » de Windows, qui
 * impose ses propres couleurs, est traité à part dans `styles.css`.
 */
export function moreContrast(theme: Theme): Theme {
  return {
    ...theme,
    colorNeutralStroke1: theme.colorNeutralStrokeAccessible,
    colorNeutralStroke2: theme.colorNeutralStrokeAccessible,
    colorNeutralStroke3: theme.colorNeutralStrokeAccessible,
    colorNeutralForeground2: theme.colorNeutralForeground1,
    colorNeutralForeground3: theme.colorNeutralForeground2,
    colorNeutralForeground4: theme.colorNeutralForeground2,
  };
}

/** Jetons d'un thème, en clair ou en sombre, en contraste accru si le système le demande. */
export function themeWith(name: ThemeName, dark: boolean, contrast: boolean): Theme {
  const theme = themeFor(name, dark);
  return contrast ? moreContrast(theme) : theme;
}

const MORE_CONTRAST = "(prefers-contrast: more)";

function systemContrast(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia(MORE_CONTRAST).matches;
}

export type ThemeMode = "system" | "light" | "dark";

const KEY = "librix.theme";

function systemDark(): boolean {
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export interface ThemeChoice {
  /** Clair, sombre ou comme le système. */
  mode: ThemeMode;
  setMode: (m: ThemeMode) => void;
  /** Sombre effectif, une fois le système consulté. */
  dark: boolean;
  /** Classique, Graphite ou Brume. */
  name: ThemeName;
  setName: (n: ThemeName) => void;
  /** Jetons à donner au `FluentProvider`. */
  theme: Theme;
  /** Classes du `FluentProvider`. */
  className: string;
}

/**
 * Choix de l'apparence (mémorisé) et thème effectif, qui suit le système en
 * mode « system ». Le thème est aussi inscrit sur la racine du document
 * (`data-lx-theme`) : les dialogues et les menus sont dessinés hors du
 * `FluentProvider`, ses classes ne les atteignent pas.
 */
export function useThemeMode(): ThemeChoice {
  const [mode, setModeState] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem(KEY);
      return saved === "light" || saved === "dark" ? saved : "system";
    } catch {
      return "system";
    }
  });
  const [sysDark, setSysDark] = useState(systemDark);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (e: MediaQueryListEvent) => setSysDark(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  const setMode = (m: ThemeMode) => {
    setModeState(m);
    try {
      localStorage.setItem(KEY, m);
    } catch {
      // choix valable pour cette session
    }
  };
  const [contrast, setContrast] = useState(systemContrast);
  useEffect(() => {
    const mq = window.matchMedia(MORE_CONTRAST);
    const onChange = (e: MediaQueryListEvent) => setContrast(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  const dark = mode === "dark" || (mode === "system" && sysDark);
  const name = useThemeName();
  useEffect(() => {
    document.documentElement.dataset.lxTheme = name;
  }, [name]);
  return {
    mode,
    setMode,
    dark,
    name,
    setName: setThemeName,
    theme: themeWith(name, dark, contrast),
    className: `provider ${dark ? "dark" : "light"}`,
  };
}
