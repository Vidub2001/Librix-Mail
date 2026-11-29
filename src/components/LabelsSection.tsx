// Paramètres › Étiquettes (lot ET) : les cinq de Thunderbird, renommables et
// recolorables, puis celles créées ici. Chaque étiquette est un mot-clé IMAP
// rangé sur le serveur avec le message : Thunderbird et les autres
// ordinateurs la retrouvent.
import { Button, Input, Menu, MenuPopover, MenuTrigger } from "@fluentui/react-components";
import { Add20Regular, ArrowDown20Regular, ArrowUp20Regular, Delete20Regular } from "@fluentui/react-icons";
import { useState } from "react";
import { colorName } from "../colors";
import { t } from "../i18n";
import { DEFAULT_LABELS, LABEL_COLORS, MAX_LABELS, keywordFor, labelViews, type LabelDef } from "../labels";
import { saveLabels, useMailSettings } from "../settings";

function ColorPicker({ color, onChange, label }: { color: string; onChange: (c: string) => void; label: string }) {
  return (
    <Menu>
      <MenuTrigger disableButtonEnhancement>
        <button
          type="button"
          className="swatch label-swatch"
          style={{ background: color }}
          aria-label={t("Couleur de « {name} » : {color}", { name: label, color: colorName(color) })}
          title={colorName(color)}
        />
      </MenuTrigger>
      <MenuPopover>
        <div className="color-swatches label-colors">
          {LABEL_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              className={c === color ? "swatch selected" : "swatch"}
              style={{ background: c }}
              aria-label={colorName(c)}
              title={colorName(c)}
              onClick={() => onChange(c)}
            />
          ))}
        </div>
      </MenuPopover>
    </Menu>
  );
}

export function LabelsSection() {
  const settings = useMailSettings();
  const defs: LabelDef[] = Array.isArray(settings.labels) && settings.labels.length > 0 ? settings.labels : DEFAULT_LABELS;
  const views = labelViews(defs);
  const [name, setName] = useState("");

  const change = (i: number, patch: Partial<LabelDef>) => saveLabels(defs.map((d, j) => (j === i ? { ...d, ...patch } : d)));
  const move = (i: number, by: number) => {
    const next = [...defs];
    const [item] = next.splice(i, 1);
    next.splice(i + by, 0, item);
    saveLabels(next);
  };
  const add = () => {
    const clean = name.trim();
    if (!clean || defs.length >= MAX_LABELS) return;
    const key = keywordFor(clean, defs.map((d) => d.key));
    saveLabels([...defs, { key, name: clean, color: LABEL_COLORS[defs.length % LABEL_COLORS.length] }]);
    setName("");
  };

  return (
    <div className="settings-pane">
      <h3 className="settings-pane-title section-title">{t("Étiquettes")}</h3>
      <div className="about-scroll">
        <p className="muted settings-hint">
          {t(
            "Les étiquettes sont gardées sur le serveur avec chaque message : Thunderbird et vos autres ordinateurs les retrouvent. Les touches 1 à 9 posent ou retirent les neuf premières, 0 les retire toutes.",
          )}
        </p>
        <ul className="labels-list">
          {views.map((v, i) => (
            <li key={v.key} className="labels-row">
              <span className="labels-number" aria-hidden="true">
                {i < 9 ? i + 1 : ""}
              </span>
              <ColorPicker color={v.color} label={v.name} onChange={(color) => change(i, { color })} />
              <Input
                className="labels-name"
                value={defs[i].name}
                placeholder={v.name}
                aria-label={t("Nom de l'étiquette {n}", { n: i + 1 })}
                onChange={(_, d) => change(i, { name: d.value })}
              />
              <Button
                appearance="subtle"
                icon={<ArrowUp20Regular />}
                disabled={i === 0}
                aria-label={t("Monter « {name} »", { name: v.name })}
                title={t("Monter")}
                onClick={() => move(i, -1)}
              />
              <Button
                appearance="subtle"
                icon={<ArrowDown20Regular />}
                disabled={i === defs.length - 1}
                aria-label={t("Descendre « {name} »", { name: v.name })}
                title={t("Descendre")}
                onClick={() => move(i, 1)}
              />
              <Button
                appearance="subtle"
                icon={<Delete20Regular />}
                disabled={v.builtin}
                aria-label={t("Supprimer « {name} »", { name: v.name })}
                title={v.builtin ? t("Étiquette de Thunderbird : elle peut être renommée, pas supprimée") : t("Supprimer")}
                onClick={() => saveLabels(defs.filter((_, j) => j !== i))}
              />
            </li>
          ))}
        </ul>
        <form
          className="labels-add"
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <Input
            value={name}
            placeholder={t("Nom de la nouvelle étiquette")}
            aria-label={t("Nom de la nouvelle étiquette")}
            maxLength={40}
            onChange={(_, d) => setName(d.value)}
          />
          <Button type="submit" icon={<Add20Regular />} disabled={!name.trim() || defs.length >= MAX_LABELS}>
            {t("Ajouter")}
          </Button>
        </form>
        <p className="muted settings-hint">
          {t(
            "Supprimer une étiquette ne la retire pas des messages : elle y reste, en gris, sous son nom d'origine. Un nom vide reprend le nom par défaut.",
          )}
        </p>
      </div>
    </div>
  );
}
