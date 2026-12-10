// « Me le rappeler plus tard » (lot PT) : choix de l'heure du retour (menu de
// la barre d'actions, clic droit) et fenêtre « Choisir la date et l'heure ».
import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Input,
  MenuDivider,
  MenuItem,
  MenuList,
} from "@fluentui/react-components";
import { Icon } from "../icons";
import { useState } from "react";
import { longDate } from "../format";
import { t } from "../i18n";
import { parseSendLater, sendLaterChoices, toLocalInput } from "../schedule";
import { ActionButtons } from "./ActionButtons";

/** Contenu du menu « Plus tard » de la barre d'actions. */
export function LaterMenuList({ onPick, onChoose }: { onPick: (at: number) => void; onChoose: () => void }) {
  return (
    <MenuList>
      {sendLaterChoices(new Date()).map((c) => (
        <MenuItem key={c.at} icon={<Icon name="later" size={16} />} secondaryContent={longDate(c.at)} onClick={() => onPick(c.at)}>
          {c.label}
        </MenuItem>
      ))}
      <MenuDivider />
      <MenuItem icon={<Icon name="event-time" size={16} />} onClick={onChoose}>
        {t("Choisir la date et l'heure…")}
      </MenuItem>
    </MenuList>
  );
}

/** Sous-menu « Me le rappeler plus tard » du clic droit ; `close` ferme tout le menu. */
export function LaterPanel({ onPick, onChoose, close }: { onPick: (at: number) => void; onChoose: () => void; close: () => void }) {
  return (
    <div className="label-panel" role="menu" aria-label={t("Me le rappeler plus tard")}>
      {sendLaterChoices(new Date()).map((c) => (
        <button
          key={c.at}
          type="button"
          role="menuitem"
          className="context-item"
          title={longDate(c.at)}
          onClick={() => {
            close();
            onPick(c.at);
          }}
        >
          <span className="context-icon">
            <Icon name="later" size={16} />
          </span>
          {c.label}
        </button>
      ))}
      <button
        type="button"
        role="menuitem"
        className="context-item"
        onClick={() => {
          close();
          onChoose();
        }}
      >
        <span className="context-icon">
          <Icon name="event-time" size={16} />
        </span>
        {t("Choisir la date et l'heure…")}
      </button>
    </div>
  );
}

/** Fenêtre « Me le rappeler plus tard » : date et heure au choix, dans l'année. */
export function LaterDialog({ onPick, onClose }: { onPick: (at: number) => void; onClose: () => void }) {
  const [value, setValue] = useState(() => toLocalInput(new Date(Date.now() + 24 * 3600 * 1000)));
  const at = parseSendLater(value, new Date());
  return (
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface className="small-dialog">
        <DialogBody>
          <DialogTitle>{t("Me le rappeler plus tard")}</DialogTitle>
          <DialogContent>
            <p className="dialog-text">
              {t(
                "Le message est rangé dans le dossier « Plus tard » de son compte, puis revient non lu dans la boîte de réception à cette heure, si Librix Mail est ouvert, sinon à son prochain démarrage.",
              )}
            </p>
            <Input type="datetime-local" aria-label={t("Date et heure du retour")} value={value} onChange={(_, d) => setValue(d.value)} />
            {value !== "" && at === null && <p className="muted small">{t("Choisissez une heure à venir, dans l'année.")}</p>}
          </DialogContent>
          <DialogActions>
            <ActionButtons>
              <Button
                appearance="primary"
                disabled={at === null}
                onClick={() => {
                  onClose();
                  if (at !== null) onPick(at);
                }}
              >
                {t("Mettre de côté")}
              </Button>
              <Button onClick={onClose}>{t("Annuler")}</Button>
            </ActionButtons>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
