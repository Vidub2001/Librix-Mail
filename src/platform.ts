// Système cible (docs/CHARTE.md) : seul endroit où l'interface demande sur quel
// système elle tourne. L'apparence est la même partout ; ce qui dépend du
// système, c'est le comportement, et il se lit ici.

export type Platform = "linux" | "windows" | "macos";

/**
 * Système d'après l'agent utilisateur du moteur web (WebKitGTK, WebView2,
 * WKWebView). Linux par défaut : c'est aussi le cas des tests sans navigateur.
 */
export function detectPlatform(userAgent: string): Platform {
  if (/Windows/i.test(userAgent)) return "windows";
  if (/Macintosh|Mac OS X/i.test(userAgent)) return "macos";
  return "linux";
}

/** Système sur lequel tourne cette fenêtre. */
export const platform: Platform = detectPlatform(typeof navigator === "undefined" ? "" : navigator.userAgent);

/**
 * Ordre des boutons d'un dialogue : sous Windows, l'action d'abord et le bouton
 * sans danger en dernier ; sous Linux et macOS, l'inverse (l'action à droite).
 */
export function actionFirst(on: Platform = platform): boolean {
  return on === "windows";
}

/**
 * Éléments donnés de l'action principale au bouton sans danger, rendus dans
 * l'ordre du système.
 */
export function inPlatformOrder<T>(fromActionToSafe: readonly T[], on: Platform = platform): T[] {
  return actionFirst(on) ? [...fromActionToSafe] : [...fromActionToSafe].reverse();
}
