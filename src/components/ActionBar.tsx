import {
  Menu,
  MenuDivider,
  MenuGroup,
  MenuGroupHeader,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  Overflow,
  OverflowItem,
  Toolbar,
  ToolbarButton,
  useIsOverflowItemVisible,
  useOverflowMenu,
} from "@fluentui/react-components";
import { Icon } from "../icons";
import { Fragment, type ReactNode } from "react";
import type { Account, Folder } from "../types";
import { FolderIcon } from "./FolderIcon";
import { t } from "../i18n";
import { shortcut, withKeys, type ShortcutId } from "../shortcuts";

interface Props {
  accounts: Account[];
  folders: Folder[];
  /** Un seul message ouvert : réponses et transfert possibles. */
  canReply: boolean;
  selectionCount: number;
  allSeen: boolean;
  allFlagged: boolean;
  onReply: (mode: "reply" | "replyAll" | "forward") => void;
  onArchive: () => void;
  onDelete: () => void;
  /** « Indésirable » ou « Pas indésirable » (lot SP1) ; absent : pas de bouton. */
  onJunk?: () => void;
  /** Toute la sélection est dans le dossier des indésirables : « Pas indésirable ». */
  allJunk?: boolean;
  /** « Restaurer » : seulement pour une sélection d'« Éléments supprimés ». */
  onRestore?: () => void;
  onMove: (folderId: string) => void;
  onToggleSeen: () => void;
  onToggleFlag: () => void;
  /** « Ouvrir dans une fenêtre » (absent dans la fenêtre du message elle-même). */
  onPopOut?: () => void;
  /** Icônes seules (libellés en info-bulle), pour l'en-tête du message. */
  compact?: boolean;
  /**
   * « Imprimer » (lot IM) : fourni par le volet de lecture quand un message y
   * est affiché ; `canPrint` faux tant que son corps n'est pas prêt.
   */
  onPrint?: () => void;
  canPrint?: boolean;
  /** Contenu du menu « Étiqueter » (lot ET) ; absent : pas d'entrée. */
  labelMenu?: ReactNode;
  /** Contenu du menu « Plus tard » (lot PT) ; absent : pas d'entrée. */
  laterMenu?: ReactNode;
  /**
   * Bouton de la colonne Agenda (lot AG), tout à droite ; absent dans la
   * fenêtre d'un message.
   */
  onToggleAgenda?: () => void;
  agendaShown?: boolean;
}

interface Item {
  id: string;
  label: string;
  icon: JSX.Element;
  disabled: boolean;
  onClick?: () => void;
  /** Début d'un groupe : petit espace avant. */
  group?: boolean;
  move?: boolean;
  /** Menu ouvert par l'entrée (« Étiqueter »). */
  submenu?: ReactNode;
}

/** Dossiers de tous les comptes, pour « Déplacer ». */
function MoveList({ accounts, folders, onMove }: Pick<Props, "accounts" | "folders" | "onMove">) {
  return (
    <MenuList className="move-menu">
      {accounts.map((account, i) => (
        <Fragment key={account.id}>
          {i > 0 && <MenuDivider />}
          <MenuGroup>
            <MenuGroupHeader>
              <span className="account-dot" style={{ background: account.color }} />
              {account.name}
            </MenuGroupHeader>
            {folders
              .filter((f) => f.accountId === account.id)
              .map((f) => (
                <MenuItem key={f.id} icon={<FolderIcon role={f.role} />} onClick={() => onMove(f.id)}>
                  <span style={{ paddingLeft: f.depth * 14 }}>{f.name}</span>
                </MenuItem>
              ))}
          </MenuGroup>
        </Fragment>
      ))}
    </MenuList>
  );
}

/** Entrée du menu « Plus » : n'apparaît que si son bouton ne tient plus dans la barre. */
function OverflowEntry({ item, p }: { item: Item; p: Props }) {
  const visible = useIsOverflowItemVisible(item.id);
  if (visible) return null;
  if (item.move || item.submenu) {
    return (
      <Menu>
        <MenuTrigger disableButtonEnhancement>
          <MenuItem icon={item.icon} disabled={item.disabled}>
            {item.label}
          </MenuItem>
        </MenuTrigger>
        <MenuPopover>{item.submenu ?? <MoveList accounts={p.accounts} folders={p.folders} onMove={p.onMove} />}</MenuPopover>
      </Menu>
    );
  }
  return (
    <MenuItem icon={item.icon} disabled={item.disabled} onClick={item.onClick}>
      {item.label}
    </MenuItem>
  );
}

/** « Plus » : seulement quand la fenêtre est trop étroite pour tout afficher. */
function OverflowMenu({ items, p }: { items: Item[]; p: Props }) {
  const { ref, isOverflowing } = useOverflowMenu<HTMLButtonElement>();
  if (!isOverflowing) return null;
  return (
    <Menu positioning="below-end">
      <MenuTrigger disableButtonEnhancement>
        <ToolbarButton ref={ref} className="action-btn" icon={<Icon name="more" />} title={t("Plus d'actions")}>
          {p.compact ? null : t("Plus")}
        </ToolbarButton>
      </MenuTrigger>
      <MenuPopover>
        <MenuList>
          {items.map((item) => (
            <OverflowEntry key={item.id} item={item} p={p} />
          ))}
        </MenuList>
      </MenuPopover>
    </Menu>
  );
}

/** Barre d'actions en tête du volet de lecture ; s'applique à la sélection. */
export function ActionBar(p: Props) {
  const none = p.selectionCount === 0;
  const items: Item[] = [
    { id: "reply", label: t("Répondre"), icon: <Icon name="reply" />, disabled: !p.canReply, onClick: () => p.onReply("reply") },
    { id: "replyAll", label: t("Rép. à tous"), icon: <Icon name="reply-all" />, disabled: !p.canReply, onClick: () => p.onReply("replyAll") },
    { id: "forward", label: t("Transférer"), icon: <Icon name="forward" />, disabled: !p.canReply, onClick: () => p.onReply("forward") },
    { id: "archive", label: t("Archiver"), icon: <Icon name="archive" />, disabled: none, onClick: p.onArchive, group: true },
    { id: "delete", label: t("Supprimer"), icon: <Icon name="delete" />, disabled: none, onClick: p.onDelete },
    ...(p.onJunk
      ? [
          p.allJunk
            ? { id: "junk", label: t("Pas indésirable"), icon: <Icon name="not-junk" />, disabled: none, onClick: p.onJunk }
            : { id: "junk", label: t("Indésirable"), icon: <Icon name="junk" />, disabled: none, onClick: p.onJunk },
        ]
      : []),
    ...(p.onRestore ? [{ id: "restore", label: t("Restaurer"), icon: <Icon name="undo" />, disabled: none, onClick: p.onRestore }] : []),
    { id: "move", label: t("Déplacer"), icon: <Icon name="move" />, disabled: none, move: true },
    {
      id: "seen",
      label: p.allSeen ? t("Non lu") : t("Lu"),
      icon: p.allSeen ? <Icon name="unread" /> : <Icon name="read" />,
      disabled: none,
      onClick: p.onToggleSeen,
      group: true,
    },
    {
      id: "flag",
      label: p.allFlagged ? t("Sans indicateur") : t("Indicateur"),
      icon: p.allFlagged ? <Icon name="flag" filled /> : <Icon name="flag" />,
      disabled: none,
      onClick: p.onToggleFlag,
    },
    ...(p.labelMenu ? [{ id: "label", label: t("Étiqueter"), icon: <Icon name="label" />, disabled: none, submenu: p.labelMenu }] : []),
    ...(p.laterMenu ? [{ id: "later", label: t("Plus tard"), icon: <Icon name="later" />, disabled: none, submenu: p.laterMenu }] : []),
    ...(p.onPrint
      ? [{ id: "print", label: t("Imprimer"), icon: <Icon name="print" />, disabled: !p.canPrint, onClick: p.onPrint, group: true }]
      : []),
  ];

  return (
    // Place réservée hors débordement : « Plus » et, à droite, « Fenêtre ».
    // La colonne Agenda ajoute un bouton d'icône seule (44 px).
    <Overflow padding={(p.compact ? (p.onPopOut ? 90 : 44) : p.onPopOut ? 130 : 64) + (p.onToggleAgenda ? 44 : 0)}>
      <Toolbar className={p.compact ? "actionbar compact" : "actionbar"} aria-label={t("Actions sur la sélection")}>
        {items.map((item) => (
          <OverflowItem key={item.id} id={item.id}>
            {item.move || item.submenu ? (
              <div className={item.group ? "action-wrap group" : "action-wrap"}>
                <Menu positioning="below-start">
                  <MenuTrigger disableButtonEnhancement>
                    <ToolbarButton
                      className="action-btn"
                      icon={item.icon}
                      disabled={item.disabled}
                      title={item.move ? t("Déplacer vers") : item.label}
                      aria-label={item.move ? undefined : item.label}
                    >
                      {p.compact ? null : item.label}
                    </ToolbarButton>
                  </MenuTrigger>
                  <MenuPopover>{item.submenu ?? <MoveList accounts={p.accounts} folders={p.folders} onMove={p.onMove} />}</MenuPopover>
                </Menu>
              </div>
            ) : (
              <ToolbarButton
                // « Répondre » : action principale du message, en couleur d'accent (docs/CHARTE.md).
                className={`action-btn${item.group ? " group" : ""}${item.id === "reply" ? " accent" : ""}`}
                icon={item.icon}
                disabled={item.disabled}
                onClick={item.onClick}
                // Raccourci clavier dans l'infobulle (lot V) ; le nom du bouton reste son libellé.
                aria-label={item.label}
                aria-keyshortcuts={shortcut(item.id)?.aria}
                title={shortcut(item.id) ? withKeys(item.label, item.id as ShortcutId) : item.label}
              >
                {p.compact ? null : item.label}
              </ToolbarButton>
            )}
          </OverflowItem>
        ))}
        <OverflowMenu items={items} p={p} />
        {p.onPopOut && (
          <ToolbarButton
            className="action-btn popout"
            icon={<Icon name="pop-out" />}
            disabled={!p.canReply}
            onClick={p.onPopOut}
            title={t("Ouvrir dans une nouvelle fenêtre")}
          >
            {p.compact ? null : t("Fenêtre")}
          </ToolbarButton>
        )}
        {p.onToggleAgenda && (
          <ToolbarButton
            className={p.agendaShown ? "action-btn agenda-toggle active" : "action-btn agenda-toggle"}
            icon={<Icon name="calendar" />}
            onClick={p.onToggleAgenda}
            aria-pressed={p.agendaShown === true}
            aria-label={t("Agenda de la semaine")}
            title={p.agendaShown ? t("Masquer l'agenda de la semaine") : t("Afficher l'agenda de la semaine")}
          />
        )}
      </Toolbar>
    </Overflow>
  );
}
