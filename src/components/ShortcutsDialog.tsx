import { Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle } from "@fluentui/react-components";
import { t } from "../i18n";
import { SHORTCUTS, type ShortcutId } from "../shortcuts";

/**
 * Liste des raccourcis clavier (lot V), ouverte par « ? » ou F1. `only` : les
 * seuls raccourcis de la fenêtre (rédaction, message seul), dans l'ordre de la liste.
 */
export function ShortcutsDialog({ onClose, only }: { onClose: () => void; only?: readonly ShortcutId[] }) {
  const shown = only ? SHORTCUTS.filter((s) => only.includes(s.id)) : SHORTCUTS;
  // Liste complète : deux colonnes, pour tenir sans défilement dans la plus petite fenêtre (1000 × 600).
  const half = only ? shown.length : Math.ceil(shown.length / 2);
  const columns = [shown.slice(0, half), shown.slice(half)].filter((c) => c.length > 0);
  return (
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface className={only ? "small-dialog shortcuts-dialog" : "shortcuts-dialog wide"}>
        <DialogBody>
          <DialogTitle>{t("Raccourcis clavier")}</DialogTitle>
          <DialogContent>
            <div className="shortcuts-columns">
              {columns.map((column) => (
                <table className="shortcuts-table" key={column[0].id}>
                  <tbody>
                    {column.map((s) => (
                      <tr key={s.id}>
                        <td>
                          <kbd>{s.keys()}</kbd>
                        </td>
                        <td>{s.label()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ))}
            </div>
            {!only && <p className="muted small">{t("Les lettres seules n'agissent pas pendant la saisie dans un champ.")}</p>}
          </DialogContent>
          <DialogActions>
            <Button appearance="primary" onClick={onClose}>
              {t("Fermer")}
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
