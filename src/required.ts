// Champs obligatoires d'un formulaire (lot IF6, docs/CHARTE.md) : marqués, et
// le bouton de validation reste inactif tant qu'il en manque, en disant
// lesquels. Un objet par affichage du formulaire : chaque champ obligatoire
// s'y déclare en se dessinant, le bouton de validation, dessiné après eux,
// y lit ce qui manque.
import { t } from "./i18n";

/** Valeur absente : texte vide ou fait d'espaces, nombre nul ou invalide. */
export function isMissing(value: string | number | null | undefined): boolean {
  if (typeof value === "number") return !Number.isFinite(value) || value <= 0;
  return (value ?? "").trim() === "";
}

/** Raison donnée par le bouton inactif : « À remplir : Serveur, Port » ; rien s'il ne manque rien. */
export function missingReason(names: readonly string[]): string | undefined {
  const unique = [...new Set(names)];
  return unique.length > 0 ? t("À remplir : {fields}", { fields: unique.join(", ") }) : undefined;
}

export interface RequiredFields {
  /** Propriétés d'un `Field` obligatoire ; `name` remplace le libellé dans la raison quand il est ambigu. */
  field: (value: string | number | null | undefined, label: string, name?: string) => { label: string; required: true };
  /**
   * Propriétés du bouton de validation. `busy` : inactif pour une autre raison
   * (envoi en cours). Incomplet, il reste atteignable au clavier et au survol
   * pour dire ce qui manque.
   */
  submit: (busy?: boolean) => { disabled: boolean; disabledFocusable: boolean; title: string | undefined };
  /** Noms des champs obligatoires vides, dans l'ordre du formulaire. */
  missing: string[];
}

export function requiredFields(): RequiredFields {
  const missing: string[] = [];
  return {
    missing,
    field: (value, label, name) => {
      if (isMissing(value)) missing.push(name ?? label);
      return { label, required: true };
    },
    submit: (busy = false) => incomplete(missingReason(missing), busy),
  };
}

/** Bouton de validation d'un formulaire incomplet pour une raison écrite (`undefined` : complet). */
export function incomplete(reason: string | undefined, busy = false): { disabled: boolean; disabledFocusable: boolean; title: string | undefined } {
  return { disabled: busy, disabledFocusable: !busy && reason !== undefined, title: busy ? undefined : reason };
}
