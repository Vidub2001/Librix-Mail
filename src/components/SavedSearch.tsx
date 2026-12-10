// Dossiers de recherche (lot DR) : fenêtre « Enregistrer cette recherche ».
import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Dropdown,
  Field,
  Input,
  Option,
} from "@fluentui/react-components";
import { useState } from "react";
import { t } from "../i18n";
import { nameProblem, type SavedSearch } from "../saved-searches";
import type { Account } from "../types";
import { ActionButtons } from "./ActionButtons";

const ALL = "";

/**
 * Nom de la recherche (la recherche elle-même par défaut) et boîtes où la
 * relancer : toutes, ou un compte. `onSave` rejette avec le message à afficher.
 */
export function SaveSearchDialog({
  query,
  accounts,
  existing,
  onSave,
  onClose,
}: {
  query: string;
  accounts: Account[];
  existing: readonly SavedSearch[];
  onSave: (name: string, accountId: string | null) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(query.slice(0, 80));
  const [scope, setScope] = useState(ALL);
  const [error, setError] = useState<string | null>(null);
  const problem = name.trim() ? nameProblem(existing, name) : null;
  const scopeLabel = (id: string) => (id === ALL ? t("Toutes les boîtes") : (accounts.find((a) => a.id === id)?.name ?? id));
  const save = () => {
    if (!name.trim() || problem) return;
    try {
      onSave(name.trim(), scope === ALL ? null : scope);
      onClose();
    } catch (e) {
      setError(String(e));
    }
  };
  return (
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface className="small-dialog">
        <DialogBody>
          <DialogTitle>{t("Enregistrer cette recherche")}</DialogTitle>
          <DialogContent className="save-search">
            <p className="dialog-text">
              {t("La recherche « {query} » apparaîtra dans le volet des dossiers, et sera relancée à chaque ouverture.", { query })}
            </p>
            <Field label={t("Nom")} validationMessage={error ?? problem ?? undefined} validationState={error || problem ? "error" : "none"}>
              <Input autoFocus data-initial-focus="" value={name} onChange={(_, d) => setName(d.value)} onKeyDown={(e) => e.key === "Enter" && save()} />
            </Field>
            {accounts.length > 1 && (
              <Field label={t("Chercher dans")}>
                <Dropdown
                  value={scopeLabel(scope)}
                  selectedOptions={[scope]}
                  onOptionSelect={(_, d) => setScope(d.optionValue ?? ALL)}
                >
                  <Option value={ALL}>{t("Toutes les boîtes")}</Option>
                  {accounts.map((a) => (
                    <Option key={a.id} value={a.id}>
                      {a.name}
                    </Option>
                  ))}
                </Dropdown>
              </Field>
            )}
          </DialogContent>
          <DialogActions>
            <ActionButtons>
              <Button appearance="primary" disabled={!name.trim() || problem !== null} onClick={save}>
                {t("Enregistrer")}
              </Button>
              <Button onClick={onClose}>{t("Annuler")}</Button>
            </ActionButtons>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
