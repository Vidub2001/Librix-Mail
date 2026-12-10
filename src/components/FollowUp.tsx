// Relances (lot RL) : choix de l'échéance (clic droit d'un message envoyé,
// rédaction), fenêtre « Choisir la date », et liste « À relancer ».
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
  MenuItemRadio,
  MenuList,
} from "@fluentui/react-components";
import { Icon } from "../icons";
import { useState, type ReactNode } from "react";
import { followUpChoices, splitFollowUps } from "../follow-up";
import { longDate } from "../format";
import { t } from "../i18n";
import { parseSendLater, toLocalInput } from "../schedule";
import type { Account, FollowUp } from "../types";
import { ActionButtons } from "./ActionButtons";

/** Sous-menu « Me prévenir si pas de réponse » du clic droit ; `close` ferme tout le menu. */
export function FollowUpPanel({
  due,
  onPick,
  onChoose,
  onCancel,
  close,
}: {
  /** Échéance actuelle, si le message est déjà suivi. */
  due: number | null;
  onPick: (at: number) => void;
  onChoose: () => void;
  onCancel: () => void;
  close: () => void;
}) {
  const item = (key: string, icon: ReactNode, label: string, action: () => void, title?: string) => (
    <button
      key={key}
      type="button"
      role="menuitem"
      className="context-item"
      title={title}
      onClick={() => {
        close();
        action();
      }}
    >
      <span className="context-icon">{icon}</span>
      {label}
    </button>
  );
  return (
    <div className="label-panel" role="menu" aria-label={t("Me prévenir si pas de réponse")}>
      {due !== null && <div className="muted small context-note">{t("Échéance : {date}", { date: longDate(due) })}</div>}
      {followUpChoices(new Date()).map((c) => item(String(c.at), <Icon name="later" size={16} />, c.label, () => onPick(c.at), longDate(c.at)))}
      {item("choose", <Icon name="event-time" size={16} />, t("Choisir la date et l'heure…"), onChoose)}
      {due !== null && item("cancel", <Icon name="close" size={16} />, t("Ne plus suivre"), onCancel)}
    </div>
  );
}

/** Menu « Relance » de la rédaction : aucune, choix rapides, ou date choisie. */
export function FollowUpMenuList({ value, onPick, onChoose }: { value: number | null; onPick: (at: number | null) => void; onChoose: () => void }) {
  return (
    <MenuList checkedValues={{ followUp: [value === null ? "none" : "set"] }}>
      <MenuItemRadio name="followUp" value="none" onClick={() => onPick(null)}>
        {t("Pas de relance")}
      </MenuItemRadio>
      {value !== null && (
        <MenuItemRadio name="followUp" value="set" secondaryContent={longDate(value)}>
          {t("Prévenir si pas de réponse")}
        </MenuItemRadio>
      )}
      <MenuDivider />
      {followUpChoices(new Date()).map((c) => (
        <MenuItem key={c.at} icon={<Icon name="later" size={16} />} secondaryContent={longDate(c.at)} onClick={() => onPick(c.at)}>
          {c.label}
        </MenuItem>
      ))}
      <MenuItem icon={<Icon name="event-time" size={16} />} onClick={onChoose}>
        {t("Choisir la date et l'heure…")}
      </MenuItem>
    </MenuList>
  );
}

/** Fenêtre « Me prévenir si pas de réponse » : date et heure au choix, dans l'année. */
export function FollowUpDialog({ onPick, onClose }: { onPick: (at: number) => void; onClose: () => void }) {
  const [value, setValue] = useState(() => toLocalInput(new Date(Date.now() + 3 * 24 * 3600 * 1000)));
  const at = parseSendLater(value, new Date());
  return (
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface className="small-dialog">
        <DialogBody>
          <DialogTitle>{t("Me prévenir si pas de réponse")}</DialogTitle>
          <DialogContent>
            <p className="dialog-text">
              {t(
                "Si aucune réponse n'est arrivée à cette date, Librix Mail vous prévient et range le message dans « À relancer ». Il faut pour cela que Librix Mail soit ouvert, sinon ce sera à son prochain démarrage.",
              )}
            </p>
            <Input type="datetime-local" aria-label={t("Date et heure de la relance")} value={value} onChange={(_, d) => setValue(d.value)} />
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
                {t("Valider")}
              </Button>
              <Button onClick={onClose}>{t("Annuler")}</Button>
            </ActionButtons>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

interface ListProps {
  items: FollowUp[];
  accounts: Account[];
  onFollowUp: (f: FollowUp) => void;
  onOpen: (f: FollowUp) => void;
  onCancel: (f: FollowUp) => void;
}

/**
 * « À relancer » : messages envoyés restés sans réponse à leur échéance, puis
 * ceux qui attendent encore, à la place de la liste des messages. Chacun se
 * relance (réponse au message envoyé, à tous ses destinataires), s'ouvre, ou
 * n'est plus suivi.
 */
export function FollowUpList({ items, accounts, onFollowUp, onOpen, onCancel }: ListProps) {
  const accountById = new Map(accounts.map((a) => [a.id, a]));
  const { due, waiting } = splitFollowUps(items, Math.floor(Date.now() / 1000));
  const row = (f: FollowUp, isDue: boolean) => {
    const account = accountById.get(f.accountId);
    return (
      <li key={`${f.accountId} ${f.messageId}`} className="scheduled-item">
        <div className="scheduled-when">
          <span className="account-dot" style={{ background: account?.color }} title={account?.email} />
          <strong>{isDue ? t("Sans réponse — envoyé : {date}", { date: longDate(f.sentAt) }) : t("Relance : {date}", { date: longDate(f.due) })}</strong>
        </div>
        <div className="scheduled-subject">{f.subject || t("(sans objet)")}</div>
        <div className="muted small scheduled-to">{t("À : {to}", { to: f.to.join(", ") })}</div>
        <div className="scheduled-actions">
          <Button size="small" appearance={isDue ? "primary" : "secondary"} icon={<Icon name="reply" />} onClick={() => onFollowUp(f)}>
            {t("Relancer")}
          </Button>
          {f.sentId !== null && (
            <Button size="small" icon={<Icon name="open-window" />} onClick={() => onOpen(f)}>
              {t("Ouvrir")}
            </Button>
          )}
          <Button size="small" appearance="subtle" icon={<Icon name="close" size={16} />} onClick={() => onCancel(f)}>
            {t("Ne plus suivre")}
          </Button>
        </div>
      </li>
    );
  };
  return (
    <section className="pane message-list scheduled-list" aria-label={t("À relancer")}>
      <div className="list-header scheduled-header">
        <h2 className="list-title">
          <Icon name="outbox" /> {t("À relancer")}
        </h2>
        <p className="muted small">
          {t("Une réponse reçue, ou une réponse envoyée d'ici, met fin au suivi. L'échéance n'est surveillée que si Librix Mail est ouvert.")}
        </p>
      </div>
      {items.length === 0 ? (
        <div className="list-empty">{t("Aucun message suivi.")}</div>
      ) : (
        <>
          {due.length > 0 && <ul className="scheduled-items">{due.map((f) => row(f, true))}</ul>}
          {waiting.length > 0 && (
            <>
              <h3 className="follow-up-section">
                <Icon name="later-due" /> {t("En attente de réponse")}
              </h3>
              <ul className="scheduled-items">{waiting.map((f) => row(f, false))}</ul>
            </>
          )}
        </>
      )}
    </section>
  );
}
