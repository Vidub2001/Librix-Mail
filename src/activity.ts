/**
 * Travail de fond pendant l'inactivité (lot VS3, décision de Fabrice du
 * 13 décembre 2026) : le passage dans tous les dossiers et le téléchargement
 * des contenus pour la lecture hors connexion attendent 10 secondes sans
 * clavier ni souris dans la fenêtre, et s'arrêtent entre deux étapes dès que
 * l'utilisateur agit. La synchronisation du dossier affiché, IDLE et les
 * nouveaux messages ne passent pas par ici : ils ne sont jamais retardés.
 */

/** Délai sans activité avant de reprendre le travail de fond. */
export const IDLE_DELAY_MS = 10_000;

/** Événements qui comptent comme une activité de l'utilisateur dans la fenêtre. */
export const ACTIVITY_EVENTS = ["keydown", "pointerdown", "pointermove", "wheel", "touchstart"] as const;

/**
 * Temps à attendre avant la prochaine étape du travail de fond (0 : tout de
 * suite). Une fenêtre cachée, réduite ou laissée pour une autre application
 * (`away`) compte comme inactive.
 */
export function idleWait(now: number, lastActivity: number, away: boolean, delay = IDLE_DELAY_MS): number {
  if (away) return 0;
  // Horloge reculée : l'activité « à venir » est ramenée à maintenant.
  const last = Math.min(lastActivity, now);
  return Math.max(0, last + delay - now);
}

/**
 * Attend que l'utilisateur ne fasse plus rien depuis `IDLE_DELAY_MS` (voir
 * `idleWait`). `lastActivity` et `away` sont relus à chaque réveil : une
 * activité pendant l'attente la prolonge.
 */
export async function waitForIdle(
  lastActivity: () => number,
  away: () => boolean,
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
  now: () => number = Date.now,
): Promise<void> {
  for (;;) {
    const wait = idleWait(now(), lastActivity(), away());
    if (wait === 0) return;
    await sleep(wait);
  }
}
