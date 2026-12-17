import { Button } from "@fluentui/react-components";
import { Icon } from "../icons";
import { LibrixSpinner } from "./LibrixSpinner";
import { longDate } from "../format";
import { t } from "../i18n";
import type { Account, ScheduledItem } from "../types";

interface Props {
  items: ScheduledItem[];
  accounts: Account[];
  onEdit: (item: ScheduledItem) => void;
  onSendNow: (item: ScheduledItem) => void;
  onDelete: (item: ScheduledItem) => void;
}

/**
 * « À envoyer » (lot W2) : messages programmés, du plus proche au plus
 * lointain, à la place de la liste des messages. Chacun se modifie (rouvert
 * dans la rédaction, retiré du programme), part tout de suite, ou se supprime.
 * S'y ajoutent les messages qui attendent un nouvel essai après un échec
 * passager (lot BE2), avec la raison de l'échec, et ceux en cours d'envoi
 * (lot BE3), sans action possible.
 */
export function ScheduledList({ items, accounts, onEdit, onSendNow, onDelete }: Props) {
  const accountById = new Map(accounts.map((a) => [a.id, a]));
  return (
    <section className="pane message-list scheduled-list" aria-label={t("À envoyer")}>
      <div className="list-header scheduled-header">
        <h2 className="list-title">
          <Icon name="scheduled" /> {t("À envoyer")}
        </h2>
        <p className="muted small">{t("Envoyés à l'heure choisie si Librix Mail est ouvert, sinon à son prochain démarrage.")}</p>
      </div>
      {items.length === 0 ? (
        <div className="list-empty">{t("Aucun message programmé.")}</div>
      ) : (
        <ul className="scheduled-items">
          {items.map((item) => {
            const account = accountById.get(item.accountId);
            return (
              <li key={item.id} className="scheduled-item">
                <div className="scheduled-when">
                  <span className="account-dot" style={{ background: account?.color }} title={account?.email} />
                  {item.sending && <LibrixSpinner size={16} />}
                  <strong>
                    {item.sending
                      ? t("Envoi en cours…")
                      : item.retry
                        ? t("Nouvel essai {when}", { when: longDate(item.sendAt) })
                        : longDate(item.sendAt)}
                  </strong>
                </div>
                <div className="scheduled-subject">{item.subject || t("(sans objet)")}</div>
                <div className="muted small scheduled-to">{t("À : {to}", { to: item.to.join(", ") })}</div>
                {item.retry && !item.sending && (
                  <div className="small scheduled-retry" role="note">
                    <Icon name="warning" size={16} /> {t("Non envoyé : {reason}", { reason: item.retry.reason })}
                  </div>
                )}
                {!item.sending && (
                  <div className="scheduled-actions">
                    <Button size="small" icon={<Icon name="edit" />} onClick={() => onEdit(item)}>
                      {t("Modifier")}
                    </Button>
                    <Button size="small" icon={<Icon name="sent" />} onClick={() => onSendNow(item)}>
                      {t("Envoyer maintenant")}
                    </Button>
                    <Button size="small" appearance="subtle" icon={<Icon name="delete" />} onClick={() => onDelete(item)}>
                      {t("Supprimer")}
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
