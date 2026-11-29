// Étiquettes (lot ET) : pastilles d'un message, et listes pour les poser ou
// les retirer (barre d'actions, clic droit).
import { MenuDivider, MenuItem, MenuList } from "@fluentui/react-components";
import { Checkmark16Regular, Dismiss16Regular, Subtract16Regular } from "@fluentui/react-icons";
import { colorName } from "../colors";
import { t } from "../i18n";
import { labelsOf, type LabelView } from "../labels";

/** Étiquette posée sur tous les messages visés, sur une partie, ou sur aucun. */
export type LabelState = boolean | "mixed";

/** État de chaque étiquette pour une sélection de messages. */
export function labelState(keywordLists: readonly (readonly string[] | undefined)[], key: string): LabelState {
  const low = key.toLowerCase();
  const on = keywordLists.filter((list) => list?.some((k) => k.toLowerCase() === low)).length;
  return on === 0 ? false : on === keywordLists.length ? true : "mixed";
}

/** Pastilles des étiquettes d'un message. */
export function LabelChips({ keywords, views }: { keywords: readonly string[] | undefined; views: readonly LabelView[] }) {
  const shown = labelsOf(keywords, views);
  if (shown.length === 0) return null;
  return (
    <span className="label-chips">
      {shown.map((l) => (
        <span key={l.key} className="label-chip" style={{ borderColor: l.color }} title={l.name}>
          <span className="label-dot" style={{ background: l.color }} aria-hidden="true" />
          {l.name}
        </span>
      ))}
    </span>
  );
}

interface PickerProps {
  views: readonly LabelView[];
  state: (key: string) => LabelState;
  onToggle: (key: string, on: boolean) => void;
  onClear: () => void;
}

const mark = (s: LabelState) => (s === true ? <Checkmark16Regular /> : s === "mixed" ? <Subtract16Regular /> : null);

/** Contenu du menu « Étiqueter » de la barre d'actions. */
export function LabelMenuList({ views, state, onToggle, onClear }: PickerProps) {
  return (
    <MenuList>
      {views.map((l, i) => {
        const s = state(l.key);
        return (
          <MenuItem
            key={l.key}
            icon={<span className="label-dot big" style={{ background: l.color }} aria-label={colorName(l.color)} />}
            secondaryContent={i < 9 ? String(i + 1) : undefined}
            onClick={() => onToggle(l.key, s !== true)}
            role="menuitemcheckbox"
            aria-checked={s === "mixed" ? "mixed" : s}
          >
            <span className="label-menu-item">
              <span className="label-menu-mark">{mark(s)}</span>
              {l.name}
            </span>
          </MenuItem>
        );
      })}
      <MenuDivider />
      <MenuItem icon={<Dismiss16Regular />} secondaryContent="0" onClick={onClear}>
        {t("Retirer toutes les étiquettes")}
      </MenuItem>
    </MenuList>
  );
}

/** Sous-menu « Étiqueter » du clic droit ; `close` ferme tout le menu. */
export function LabelPanel({ views, state, onToggle, onClear, close }: PickerProps & { close: () => void }) {
  return (
    <div className="label-panel" role="menu" aria-label={t("Étiqueter")}>
      {views.map((l) => {
        const s = state(l.key);
        return (
          <button
            key={l.key}
            type="button"
            role="menuitemcheckbox"
            aria-checked={s === "mixed" ? "mixed" : s}
            className="context-item"
            onClick={() => {
              close();
              onToggle(l.key, s !== true);
            }}
          >
            <span className="label-menu-mark">{mark(s)}</span>
            <span className="label-dot big" style={{ background: l.color }} aria-hidden="true" />
            {l.name}
          </button>
        );
      })}
      <button
        type="button"
        role="menuitem"
        className="context-item"
        onClick={() => {
          close();
          onClear();
        }}
      >
        <span className="label-menu-mark">
          <Dismiss16Regular />
        </span>
        {t("Retirer toutes les étiquettes")}
      </button>
    </div>
  );
}
