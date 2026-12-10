// Modifications non enregistrées (lot IF6b) : les signatures et les modèles
// gardent leur bouton « Enregistrer » ; quitter leur rubrique, changer de
// compte ou fermer les paramètres sans l'avoir utilisé ne les perd plus en
// silence. La rubrique déclare ce qui reste à enregistrer ; avant de partir,
// la fenêtre des paramètres pose la question.
import { Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle } from "@fluentui/react-components";
import { useEffect, useRef, useState, type MutableRefObject } from "react";
import { t } from "../i18n";
import { ActionButtons } from "./ActionButtons";
import { LibrixSpinner } from "./LibrixSpinner";

/** Ce qu'une rubrique n'a pas encore enregistré. */
export interface Unsaved {
  /** Phrase du dialogue : « Les signatures ont été modifiées. » */
  message: string;
  /** Enregistre ; une erreur laisse le dialogue ouvert et s'y affiche. */
  save: () => Promise<void>;
}

export interface UnsavedGuard {
  /** Tenu à jour par la rubrique affichée ; `null` : rien à enregistrer. */
  pending: MutableRefObject<Unsaved | null>;
  /** Fait `action` tout de suite, ou après la réponse s'il reste des modifications. */
  leave: (action: () => void) => void;
  /** Dialogue à afficher, s'il y a une question en cours. */
  dialog: JSX.Element | null;
}

/** Garde d'une fenêtre : une seule question à la fois. */
export function useUnsavedGuard(): UnsavedGuard {
  const pending = useRef<Unsaved | null>(null);
  const [asking, setAsking] = useState<{ unsaved: Unsaved; action: () => void } | null>(null);
  const leave = (action: () => void) => {
    if (pending.current) setAsking({ unsaved: pending.current, action });
    else action();
  };
  const dialog = asking ? (
    <UnsavedDialog
      message={asking.unsaved.message}
      onSave={asking.unsaved.save}
      onDone={(go) => {
        setAsking(null);
        if (!go) return;
        pending.current = null;
        asking.action();
      }}
    />
  ) : null;
  return { pending, leave, dialog };
}

/** À appeler par la rubrique à chaque affichage : déclare, ou retire, ce qui reste à enregistrer. */
export function useUnsaved(pending: MutableRefObject<Unsaved | null> | undefined, unsaved: Unsaved | null): void {
  useEffect(() => {
    if (pending) pending.current = unsaved;
  });
  useEffect(
    () => () => {
      if (pending) pending.current = null;
    },
    [pending],
  );
}

function UnsavedDialog(p: { message: string; onSave: () => Promise<void>; onDone: (go: boolean) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await p.onSave();
      p.onDone(true);
    } catch (e) {
      setError(String(e));
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(_, d) => !d.open && !busy && p.onDone(false)}>
      <DialogSurface className="small-dialog">
        <DialogBody>
          <DialogTitle>{t("Modifications non enregistrées")}</DialogTitle>
          <DialogContent>
            <p className="dialog-text">{p.message}</p>
            {error && <p className="dialog-error">{error}</p>}
          </DialogContent>
          <DialogActions>
            <ActionButtons>
              <Button appearance="primary" disabled={busy} onClick={save} icon={busy ? <LibrixSpinner size={20} /> : undefined}>
                {t("Enregistrer")}
              </Button>
              <Button disabled={busy} onClick={() => p.onDone(true)}>
                {t("Abandonner")}
              </Button>
              <Button disabled={busy} onClick={() => p.onDone(false)}>
                {t("Annuler")}
              </Button>
            </ActionButtons>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
