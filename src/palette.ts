// Palette de commandes (lot IFP) : une fenêtre de recherche de commandes,
// ouverte par Ctrl+K. On tape quelques lettres, on choisit, la commande
// s'exécute sur l'élément courant. Ici, la partie sans interface : ce qu'est
// une commande et comment on la cherche.
import { folded } from "./move-targets";
import { SHORTCUTS, type ShortcutId } from "./shortcuts";

export interface PaletteCommand {
  id: string;
  label: string;
  /** Raccourci clavier, rappelé à côté du nom. */
  keys?: string;
  /** Pourquoi la commande ne peut pas s'exécuter maintenant ; absente : elle le peut. */
  reason?: string;
  run: () => void;
}

/**
 * Commandes tirées de la liste des raccourcis (`shortcuts.ts`), seule source
 * des noms et des touches : celles dont `actions` donne l'exécution, dans
 * l'ordre de la fenêtre d'aide. `reasons` dit pourquoi l'une d'elles est
 * indisponible ; elle reste affichée, grisée.
 */
export function shortcutCommands(
  actions: Partial<Record<ShortcutId, () => void>>,
  reasons: Partial<Record<ShortcutId, string | undefined>> = {},
): PaletteCommand[] {
  const commands: PaletteCommand[] = [];
  for (const s of SHORTCUTS) {
    const run = actions[s.id];
    if (run) commands.push({ id: s.id, label: s.label(), keys: s.keys(), reason: reasons[s.id], run });
  }
  return commands;
}

/**
 * Commandes dont le nom contient tous les mots tapés, sans tenir compte de la
 * casse ni des accents. Celles dont le nom commence par la saisie d'abord ;
 * l'ordre d'origine est gardé pour le reste. Saisie vide : toutes.
 */
export function filterCommands(commands: readonly PaletteCommand[], query: string): PaletteCommand[] {
  const typed = folded(query).trim();
  if (typed === "") return [...commands];
  const words = typed.split(/\s+/);
  const matching = commands.filter((c) => {
    const name = folded(c.label);
    return words.every((w) => name.includes(w));
  });
  const first = matching.filter((c) => folded(c.label).startsWith(typed));
  return [...first, ...matching.filter((c) => !first.includes(c))];
}

/** Rang de la commande suivante ou précédente dans la liste affichée, en boucle. */
export function nextCommandIndex(count: number, current: number, backwards: boolean): number {
  if (count <= 0) return -1;
  if (current < 0 || current >= count) return backwards ? count - 1 : 0;
  return (current + (backwards ? count - 1 : 1)) % count;
}
