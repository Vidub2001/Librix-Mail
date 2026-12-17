import {
  Avatar,
  Checkbox,
  Menu,
  MenuItem,
  MenuItemRadio,
  MenuList,
  MenuPopover,
  MenuTrigger,
  SearchBox,
  Text,
  ToolbarButton,
} from "@fluentui/react-components";
import { Icon } from "../icons";
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { defaultRangeExtractor, useVirtualizer, type Range } from "@tanstack/react-virtual";
import { groupByDate, listDate } from "../format";
import { useGeneral } from "../general";
import { shortcut } from "../shortcuts";
import { ContextMenu, type ContextMenuItem } from "./ContextMenu";
import type { Account, Folder, MessageSummary } from "../types";
import { isUnified } from "../unified";
import { t } from "../i18n";
import { LibrixSpinner } from "./LibrixSpinner";

import type { ThreadInfo } from "../conversations";
import type { LabelView } from "../labels";
import { laterDue } from "../later";
import { LabelChips } from "./Labels";

export type SortMode = "date-desc" | "date-asc" | "from" | "subject";
export type FilterMode = "all" | "unread" | "flagged" | "attachments";

const SORTS: { value: SortMode; label: string }[] = [
  { value: "date-desc", label: t("Date (récents d'abord)") },
  { value: "date-asc", label: t("Date (anciens d'abord)") },
  { value: "from", label: t("Expéditeur") },
  { value: "subject", label: t("Objet") },
];

const FILTERS: { value: FilterMode; label: string }[] = [
  { value: "all", label: t("Tous") },
  { value: "unread", label: t("Non lus") },
  { value: "flagged", label: t("Avec indicateur") },
  { value: "attachments", label: t("Avec pièces jointes") },
];

interface Props {
  folder: Folder | undefined;
  account: Account | undefined;
  /** Tous les comptes : couleur de chaque message dans un dossier unifié. */
  accounts: Account[];
  messages: MessageSummary[];
  selectedIds: number[];
  loading: boolean;
  search: string;
  onSearch: (value: string) => void;
  sort: SortMode;
  onSort: (sort: SortMode) => void;
  filter: FilterMode;
  onFilter: (filter: FilterMode) => void;
  onSelectAll: (all: boolean) => void;
  /** Menu à côté de la case : tout, rien, les non lus ou les lus de la liste affichée. */
  onSelectWhere: (which: "all" | "none" | "unread" | "read") => void;
  onSelect: (id: number, mode: "single" | "toggle" | "range") => void;
  /** Double-clic : ouvre le message dans sa propre fenêtre. */
  onOpen: (m: MessageSummary) => void;
  onDragStart: (id: number) => void;
  onDragEnd: () => void;
  /** Actions au survol d'un message. */
  onQuickSeen: (m: MessageSummary) => void;
  onQuickFlag: (m: MessageSummary) => void;
  onQuickDelete: (m: MessageSummary) => void;
  /** Conversations (lot U2) : place de chaque ligne, et dépliage. */
  threads?: Map<number, ThreadInfo>;
  onToggleThread?: (conversation: number) => void;
  /** Clic droit › lu / non lu et indicateur : ce message, ou la sélection qui le contient. */
  onMenuSeen: (m: MessageSummary) => void;
  onMenuFlag: (m: MessageSummary) => void;
  /** Clic droit › Supprimer (ce message, ou la sélection qui le contient). */
  onMenuDelete: (m: MessageSummary) => void;
  /** Clic droit › Signaler comme indésirable, ou Ce n'est pas un indésirable (lot SP1). */
  onMenuJunk: (m: MessageSummary) => void;
  /** Le message (ou la sélection qui le contient) est dans le dossier des indésirables. */
  junkShown: (m: MessageSummary) => boolean;
  /**
   * Clic droit › Déplacer vers… : sous-menu de choix du dossier, pour le
   * message ou la sélection qui le contient (lot Q) ; `close` ferme le menu.
   */
  movePanel: (m: MessageSummary, close: () => void) => ReactNode;
  /** Clic droit › Étiqueter : sous-menu des étiquettes (lot ET). */
  labelPanel: (m: MessageSummary, close: () => void) => ReactNode;
  /** Clic droit › Me le rappeler plus tard (lot PT). */
  laterPanel: (m: MessageSummary, close: () => void) => ReactNode;
  /** Clic droit › Me prévenir si pas de réponse (lot RL), pour un message envoyé. */
  followUpPanel?: (m: MessageSummary, close: () => void) => ReactNode;
  /** Le message est dans « Éléments envoyés » : la relance est proposée. */
  followable?: (m: MessageSummary) => boolean;
  /** Étiquettes définies, pour les pastilles des lignes (lot ET). */
  labelViews: LabelView[];
  /** Clic droit › Restaurer, pour un message d'« Éléments supprimés » (ou la sélection qui le contient). */
  onMenuRestore: (m: MessageSummary) => void;
  /** Le message est dans « Éléments supprimés » : « Restaurer » proposé. */
  restorable: (m: MessageSummary) => boolean;
  /** Clic droit › Créer une règle (expéditeur ou objet du message). */
  onCreateRule: (m: MessageSummary, from: "sender" | "subject") => void;
  /** Enregistrer en `.eml` (ce message, ou la sélection qui le contient : lot E8a). */
  onExport: (m: MessageSummary) => void;
  /** Entrée dans la recherche : recherche dans tous les dossiers de tous les comptes. */
  onSearchSubmit: (query: string) => void;
  /**
   * Résultats de recherche affichés à la place du dossier : `more`, la
   * recherche dans le cache a une suite ; `withoutBody`, messages sans leur
   * contenu sur cet ordinateur (lot VT3).
   */
  searchMode: { query: string; searching: boolean; more?: boolean; withoutBody?: number } | null;
  /** Bout de la liste atteint : suite des résultats de recherche (lot VT3). */
  onEndReached?: () => void;
  onCloseSearch: () => void;
  /** Nom de la recherche enregistrée affichée (lot DR), à la place de la recherche. */
  savedSearchName?: string;
  /** « Enregistrer cette recherche » (lot DR) : absent pour une recherche déjà enregistrée. */
  onSaveSearch?: () => void;
  /** Nom du dossier d'un message (affiché dans les résultats de recherche). */
  folderLabel: (folderId: string) => string;
}

/**
 * Remplace l'image de glisser par défaut (tout le bloc du message, opaque)
 * par une petite étiquette semi-transparente placée en bas à droite du curseur,
 * comme les clients mail courants : le dossier visé reste visible sous la souris.
 */
function setDragGhost(dt: DataTransfer, label: string) {
  const ghost = document.createElement("div");
  ghost.className = "drag-ghost";
  ghost.textContent = `✉  ${label}`;
  document.body.appendChild(ghost);
  dt.setDragImage(ghost, -14, -10);
  setTimeout(() => ghost.remove(), 0);
}

/**
 * Liste dessinée par fenêtre (lot VT1) : seules les lignes visibles, et
 * quelques-unes autour, sont dans la page. Hauteurs estimées avant d'être
 * mesurées : une ligne de message (trois lignes de texte), un intertitre de date.
 */
const ROW_ESTIMATE = 78;
const LABEL_ESTIMATE = 30;
/** Lignes dessinées au-delà de la partie visible, de chaque côté. */
const OVERSCAN = 12;
/** Lignes restantes sous la vue quand la suite d'une recherche est demandée (lot VT3). */
const END_MARGIN = 20;

/** Élément de la liste : un intertitre de date, ou un message. */
type ListItem = { kind: "label"; label: string } | { kind: "row"; m: MessageSummary };

/** Première ligne de chaque année, dans l'ordre de la liste (réglette des années, lot VT1). */
function yearStarts(items: ListItem[]): { year: number; index: number }[] {
  const out: { year: number; index: number }[] = [];
  items.forEach((item, index) => {
    if (item.kind !== "row") return;
    const year = new Date(item.m.date * 1000).getFullYear();
    if (out[out.length - 1]?.year !== year) out.push({ year, index });
  });
  return out;
}

/** Rend le focus à la liste qui porte la ligne (`aria-activedescendant`). */
function focusList(row: HTMLElement) {
  row.closest<HTMLElement>("[role='listbox']")?.focus();
}

/**
 * Garde le focus sur la ligne pendant l'appui du bouton gauche, puis le rend à
 * la liste au relâchement ou à la fin d'un glisser. Sous WebKitGTK, déplacer le
 * focus pendant l'appui empêche le glisser de démarrer (lot RC1).
 */
function holdFocus(row: HTMLElement, held: { current: boolean }) {
  held.current = true;
  const release = () => {
    held.current = false;
    window.removeEventListener("pointerup", release, true);
    window.removeEventListener("pointercancel", release, true);
    window.removeEventListener("dragend", release, true);
    if (document.activeElement === row) focusList(row);
  };
  window.addEventListener("pointerup", release, true);
  window.addEventListener("pointercancel", release, true);
  window.addEventListener("dragend", release, true);
}

/** Identifiant de la ligne d'un message (`aria-activedescendant`). */
const rowId = (id: number) => `msg-row-${id}`;

interface RowActions {
  select: (id: number, mode: "single" | "toggle" | "range") => void;
  open: (m: MessageSummary) => void;
  dragStart: (id: number) => void;
  dragEnd: () => void;
  quickSeen: (m: MessageSummary) => void;
  quickFlag: (m: MessageSummary) => void;
  quickDelete: (m: MessageSummary) => void;
  menu: (m: MessageSummary, x: number, y: number) => void;
  /** Déplie ou replie une conversation (lot U2). */
  toggleThread: (conversation: number) => void;
}

/** Une ligne de la liste ; mémorisée pour ne pas tout redessiner à chaque clic. */
const Row = memo(function Row({
  m,
  selected,
  active,
  selectionSize,
  ownerColor,
  ownerName,
  folderText,
  thread,
  labels,
  actions,
}: {
  /** Formats de date/heure : change quand le réglage change, pour redessiner. */
  stamp: string;
  m: MessageSummary;
  selected: boolean;
  /** Ligne active au clavier (`aria-activedescendant` de la liste). */
  active: boolean;
  selectionSize: number;
  ownerColor?: string;
  ownerName?: string;
  folderText?: string;
  /** Place dans une conversation (lot U2) ; absente pour un message seul. */
  thread?: ThreadInfo;
  /** Étiquettes définies (lot ET). */
  labels: LabelView[];
  actions: RowActions;
}) {
  // Appui du bouton gauche en cours sur cette ligne (voir `holdFocus`).
  const held = useRef(false);
  // Conversation : la ligne de tête est en gras s'il reste un non lu dans la conversation.
  const unread = thread?.head ? thread.unread > 0 : !m.flags.seen;
  const classes = [
    "msg",
    unread && "unread",
    selected && "selected",
    active && "active",
    thread && !thread.head && "thread-member",
    thread?.sent && "thread-sent",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <div
      id={rowId(m.id)}
      role="option"
      // Focus porté par la liste (aria-activedescendant) : la ligne reste
      // focalisable par programme (option, règle Sonar S6852), mais le focus
      // reçu d'un clic est aussitôt rendu à la liste. Une ligne focalisée
      // l'emportait en disparaissant (Suppr), et les flèches ne répondaient
      // plus (lot R2). Pendant un appui du bouton gauche, le focus reste sur la
      // ligne jusqu'au relâchement : WebKitGTK abandonne le glisser-déposer si
      // le focus change pendant l'appui (lot RC1).
      tabIndex={-1}
      onPointerDown={(e) => {
        if (e.button === 0) holdFocus(e.currentTarget, held);
      }}
      onFocus={(e) => {
        if (!held.current) focusList(e.currentTarget);
      }}
      aria-selected={selected}
      className={classes}
      draggable
      onDragStart={(e) => {
        // WebKitGTK exige des données pour démarrer le glisser.
        e.dataTransfer.setData("text/plain", m.subject);
        e.dataTransfer.effectAllowed = "move";
        const count = selected ? selectionSize : 1;
        setDragGhost(e.dataTransfer, count > 1 ? t("{n} éléments", { n: count }) : m.subject);
        actions.dragStart(m.id);
      }}
      onDragEnd={actions.dragEnd}
      onClick={(e) => actions.select(m.id, e.shiftKey ? "range" : e.ctrlKey || e.metaKey ? "toggle" : "single")}
      onDoubleClick={() => actions.open(m)}
      onContextMenu={(e) => {
        e.preventDefault();
        actions.menu(m, e.clientX, e.clientY);
      }}
    >
      {thread?.head && (
        <button
          type="button"
          className="thread-toggle"
          aria-expanded={thread.expanded}
          aria-label={thread.expanded ? t("Replier la conversation") : t("Déplier la conversation")}
          title={thread.expanded ? t("Replier la conversation") : t("Déplier la conversation")}
          onClick={(e) => {
            e.stopPropagation();
            actions.toggleThread(thread.conversation);
          }}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          {thread.expanded ? <Icon name="chevron-down" size={16} /> : <Icon name="chevron-right" size={16} />}
        </button>
      )}
      <Avatar className="msg-avatar" name={m.fromName || m.fromEmail} size={36} color="colorful" />
      <div className="msg-body">
        <div className="msg-line">
          {ownerColor !== undefined && (
            <span className="account-dot msg-account-dot" style={{ background: ownerColor }} title={ownerName} role="img" aria-label={ownerName} />
          )}
          <span className="msg-from">{m.fromName || m.fromEmail}</span>
          {thread?.head && (
            <span className="thread-count" title={t("{n} messages dans la conversation", { n: thread.count })}>
              {thread.count}
            </span>
          )}
          <span className="msg-meta">
            {m.hasAttachments && <Icon name="attachment" size={16} />}
            {/* États écrits (lot IFD, docs/CHARTE.md) : jamais la couleur ou la graisse seules. */}
            {!m.flags.seen && <span className="msg-state unread">{t("Non lu")}</span>}
            {m.flags.flagged && (
              <span className="msg-state flagged" role="img" aria-label={t("Indicateur")} title={t("Indicateur")}>
                <Icon name="flag" size={16} filled className="flag" />
              </span>
            )}
            <span className="msg-date">{listDate(m.date)}</span>
          </span>
          {/* Actions au survol, à la place de la date ; un clic n'y sélectionne pas la ligne. */}
          <span className="msg-actions">
            <button
              type="button"
              title={m.flags.seen ? t("Marquer comme non lu") : t("Marquer comme lu")}
              onClick={(e) => {
                e.stopPropagation();
                actions.quickSeen(m);
              }}
            >
              {m.flags.seen ? <Icon name="unread" size={16} /> : <Icon name="read" size={16} />}
            </button>
            <button
              type="button"
              className={m.flags.flagged ? "on" : undefined}
              aria-pressed={m.flags.flagged}
              title={m.flags.flagged ? t("Retirer l'indicateur") : t("Indicateur")}
              onClick={(e) => {
                e.stopPropagation();
                actions.quickFlag(m);
              }}
            >
              {m.flags.flagged ? <Icon name="flag" size={16} filled /> : <Icon name="flag" size={16} />}
            </button>
            <button
              type="button"
              className="danger"
              title={t("Supprimer")}
              onClick={(e) => {
                e.stopPropagation();
                actions.quickDelete(m);
              }}
            >
              <Icon name="delete" size={16} />
            </button>
          </span>
        </div>
        <div className="msg-subject">
          {folderText !== undefined && <span className="msg-folder">{folderText}</span>}
          {thread?.sent && <span className="msg-folder">{t("Envoyé")}</span>}
          <LabelChips keywords={m.flags.keywords} views={labels} />
          {(() => {
            const due = laterDue(m.flags.keywords);
            return due !== null ? <span className="msg-folder">{t("Revient {when}", { when: listDate(due) })}</span> : null;
          })()}
          {m.subject || t("(sans objet)")}
        </div>
        <div className="msg-preview">{m.preview}</div>
      </div>
    </div>
  );
});

export function MessageList(p: Props) {
  const general = useGeneral();
  const stamp = `${general.timeFormat}|${general.dateFormat}`;
  const grouped = p.sort === "date-desc";
  // Lot VT1 : toute la liste est connue, seule la partie visible est dessinée.
  const groups = useMemo(
    () => (grouped ? groupByDate(p.messages) : [{ label: "", items: p.messages }]),
    [grouped, p.messages],
  );
  const items = useMemo<ListItem[]>(
    () => groups.flatMap((g): ListItem[] => [...(g.label ? [{ kind: "label" as const, label: g.label }] : []), ...g.items.map((m) => ({ kind: "row" as const, m }))]),
    [groups],
  );
  /** Rang de chaque message dans `items`. */
  const itemIndex = useMemo(() => {
    const map = new Map<number, number>();
    items.forEach((item, i) => {
      if (item.kind === "row") map.set(item.m.id, i);
    });
    return map;
  }, [items]);
  // Réglette des années (lot VT1) : dans un dossier créé par l'utilisateur seulement
  // (jamais la réception, les envoyés, une vue unifiée ou une recherche : choix de
  // Fabrice), triée par date, sur plusieurs années.
  const railable = p.folder?.role === "custom" && !isUnified(p.folder.id) && p.searchMode === null;
  const years = useMemo(
    () => (railable && (p.sort === "date-desc" || p.sort === "date-asc") ? yearStarts(items) : []),
    [items, p.sort, railable],
  );
  const selectedSet = useMemo(() => new Set(p.selectedIds), [p.selectedIds]);
  /**
   * Ligne active au clavier (relecture complète n° 35) : la liste reçoit le
   * focus (Tab), les flèches déplacent la sélection (Maj : l'étendent),
   * Entrée ouvre le message dans une fenêtre, la touche Menu ou Maj+F10
   * ouvre son menu. Par défaut, la dernière ligne sélectionnée.
   */
  const [activeId, setActiveId] = useState<number | null>(null);
  const active = activeId !== null && p.messages.some((m) => m.id === activeId) ? activeId : (p.selectedIds[p.selectedIds.length - 1] ?? null);
  const order = useMemo(() => groups.flatMap((g) => g.items), [groups]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const activeIndex = active === null ? undefined : itemIndex.get(active);
  // La ligne active reste dessinée même hors de vue : `aria-activedescendant` la désigne.
  const rangeExtractor = useCallback(
    (range: Range) => {
      const indexes = defaultRangeExtractor(range);
      return activeIndex === undefined || indexes.includes(activeIndex) ? indexes : [...indexes, activeIndex].sort((a, b) => a - b);
    },
    [activeIndex],
  );
  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: (i) => (items[i]?.kind === "label" ? LABEL_ESTIMATE : ROW_ESTIMATE),
    getItemKey: (i) => {
      const item = items[i];
      return item?.kind === "row" ? item.m.id : `label-${item?.label ?? i}`;
    },
    overscan: OVERSCAN,
    rangeExtractor,
  });
  // Bout de la liste en vue : suite des résultats demandée (lot VT3).
  const lastShown = virtualizer.range?.endIndex ?? -1;
  const { onEndReached } = p;
  useEffect(() => {
    if (onEndReached && items.length > 0 && lastShown >= items.length - END_MARGIN) onEndReached();
  }, [onEndReached, lastShown, items.length]);
  // Année de la première ligne visible, mise en avant dans la réglette.
  const firstVisible = virtualizer.getVirtualItems().find((v) => items[v.index]?.kind === "row" && v.end > (virtualizer.scrollOffset ?? 0));
  const firstItem = firstVisible ? items[firstVisible.index] : undefined;
  const currentYear = firstItem?.kind === "row" ? new Date(firstItem.m.date * 1000).getFullYear() : undefined;
  // Réglette montrée au survol, et pendant un moment après chaque défilement.
  const wrapRef = useRef<HTMLDivElement>(null);
  const railTimer = useRef<number | undefined>(undefined);
  const showRail = () => {
    const wrap = wrapRef.current;
    if (!wrap || years.length < 2) return;
    wrap.classList.add("scrolling");
    window.clearTimeout(railTimer.current);
    railTimer.current = window.setTimeout(() => wrap.classList.remove("scrolling"), 1500);
  };
  /** Amène le message `id` dans la partie visible de la liste. */
  const reveal = (id: number) => {
    const i = itemIndex.get(id);
    if (i !== undefined) virtualizer.scrollToIndex(i, { align: "auto" });
  };
  // Gestionnaires stables : une ligne ne se redessine que si son message ou sa sélection change.
  const live = useRef(p);
  live.current = p;
  const actions = useMemo<RowActions>(
    () => ({
      select: (id, mode) => {
        setActiveId(id);
        live.current.onSelect(id, mode);
      },
      open: (m) => live.current.onOpen(m),
      dragStart: (id) => live.current.onDragStart(id),
      dragEnd: () => live.current.onDragEnd(),
      quickSeen: (m) => live.current.onQuickSeen(m),
      quickFlag: (m) => live.current.onQuickFlag(m),
      quickDelete: (m) => live.current.onQuickDelete(m),
      menu: (m, x, y) => setMenu({ m, x, y }),
      toggleThread: (n) => live.current.onToggleThread?.(n),
    }),
    [],
  );
  const [menu, setMenu] = useState<{ m: MessageSummary; x: number; y: number } | null>(null);
  const menuItems = (m: MessageSummary): ContextMenuItem[] => {
    const sender = m.fromName || m.fromEmail;
    const subject = m.subject.length > 40 ? `${m.subject.slice(0, 40)}…` : m.subject;
    return [
      { label: t("Ouvrir dans une fenêtre"), icon: <Icon name="open-window" size={16} />, onClick: () => p.onOpen(m) },
      {
        label: m.flags.seen ? t("Marquer comme non lu") : t("Marquer comme lu"),
        icon: m.flags.seen ? <Icon name="unread" size={16} /> : <Icon name="read" size={16} />,
        keys: shortcut("seen")?.keys(),
        ariaKeys: shortcut("seen")?.aria,
        onClick: () => p.onMenuSeen(m),
      },
      {
        label: m.flags.flagged ? t("Retirer l'indicateur") : t("Ajouter un indicateur"),
        icon: m.flags.flagged ? <Icon name="flag" size={16} filled /> : <Icon name="flag" size={16} />,
        keys: shortcut("flag")?.keys(),
        ariaKeys: shortcut("flag")?.aria,
        onClick: () => p.onMenuFlag(m),
      },
      {
        label: t("Créer une règle : messages de {sender}…", { sender }),
        icon: <Icon name="filter" size={16} />,
        disabled: !m.fromEmail,
        onClick: () => p.onCreateRule(m, "sender"),
      },
      {
        label: t("Créer une règle : objet « {subject} »…", { subject }),
        icon: <Icon name="filter" size={16} />,
        disabled: !m.subject.trim(),
        onClick: () => p.onCreateRule(m, "subject"),
      },
      { label: t("Déplacer"), icon: <Icon name="move" size={16} />, panel: (close) => p.movePanel(m, close) },
      { label: t("Étiqueter"), icon: <Icon name="label" size={16} />, panel: (close) => p.labelPanel(m, close) },
      { label: t("Me le rappeler plus tard"), icon: <Icon name="later" size={16} />, panel: (close) => p.laterPanel(m, close) },
      ...(p.followUpPanel && p.followable?.(m)
        ? [{ label: t("Me prévenir si pas de réponse"), icon: <Icon name="later-due" size={16} />, panel: (close: () => void) => p.followUpPanel?.(m, close) }]
        : []),
      { label: t("Enregistrer (.eml)"), icon: <Icon name="save" size={16} />, onClick: () => p.onExport(m) },
      p.junkShown(m)
        ? { label: t("Ce n'est pas un indésirable"), icon: <Icon name="not-junk" size={16} />, keys: shortcut("junk")?.keys(),
            ariaKeys: shortcut("junk")?.aria, onClick: () => p.onMenuJunk(m) }
        : { label: t("Signaler comme indésirable"), icon: <Icon name="junk" size={16} />, keys: shortcut("junk")?.keys(),
            ariaKeys: shortcut("junk")?.aria, onClick: () => p.onMenuJunk(m) },
      ...(p.restorable(m) ? [{ label: t("Restaurer"), icon: <Icon name="undo" size={16} />, onClick: () => p.onMenuRestore(m) }] : []),
      { label: t("Supprimer"), icon: <Icon name="delete" size={16} />, danger: true, keys: shortcut("delete")?.keys(),
        ariaKeys: shortcut("delete")?.aria, onClick: () => p.onMenuDelete(m) },
    ];
  };
  const searching = p.searchMode !== null;
  const unified = isUnified(p.folder?.id) || searching;
  const accountById = new Map(p.accounts.map((a) => [a.id, a]));
  const allSelected = p.messages.length > 0 && p.selectedIds.length >= p.messages.length && p.messages.every((m) => selectedSet.has(m.id));
  const someSelected = p.selectedIds.length > 0 && !allSelected;
  const filtering = p.filter !== "all" || p.search.trim() !== "";

  return (
    <section className="pane message-list" aria-label={t("Messages")}>
      <div className="list-tools">
        {/* Comme Mailo : la case ouvre le choix (tous, aucun, non lus, lus) au lieu de tout cocher. */}
        <Menu>
          <MenuTrigger disableButtonEnhancement>
            <Checkbox
              checked={allSelected ? true : someSelected ? "mixed" : false}
              onChange={() => undefined}
              aria-label={t("Sélectionner")}
              aria-haspopup="menu"
              title={t("Sélectionner")}
              disabled={p.messages.length === 0}
            />
          </MenuTrigger>
          <MenuPopover>
            <MenuList>
              <MenuItem onClick={() => p.onSelectWhere("all")}>{t("Tous")}</MenuItem>
              <MenuItem onClick={() => p.onSelectWhere("none")}>{t("Aucun")}</MenuItem>
              <MenuItem onClick={() => p.onSelectWhere("unread")}>{t("Non lus")}</MenuItem>
              <MenuItem onClick={() => p.onSelectWhere("read")}>{t("Lus")}</MenuItem>
            </MenuList>
          </MenuPopover>
        </Menu>
        <SearchBox
          className="list-search"
          size="small"
          placeholder={t("Rechercher partout")}
          title={t("Cherche dans tous les dossiers de tous les comptes, contenu des messages compris. Critères : de:nom, à:nom, objet:mot, avant:16/11/2026, après:01/11/2026, est:nonlu, est:lu, est:indicateur, avec:pj, \"phrase exacte\", -mot pour exclure.")}
          value={p.search}
          onChange={(_, d) => p.onSearch(d.value)}
          onKeyDown={(e) => {
            // Valeur lue dans le champ : `p.search` peut avoir une frappe de retard
            // quand Entrée suit aussitôt la saisie (collage, test d'interface).
            if (e.key === "Enter") p.onSearchSubmit(e.currentTarget.value);
            if (e.key === "Escape" && searching) p.onCloseSearch();
          }}
        />
        <Menu
          checkedValues={{ sort: [p.sort] }}
          onCheckedValueChange={(_, d) => p.onSort(d.checkedItems[0] as SortMode)}
        >
          <MenuTrigger disableButtonEnhancement>
            <ToolbarButton className={p.sort !== "date-desc" ? "list-tool on" : "list-tool"} icon={<Icon name="sort" size={16} />}>
              {t("Trier")}
            </ToolbarButton>
          </MenuTrigger>
          <MenuPopover>
            <MenuList>
              {SORTS.map((s) => (
                <MenuItemRadio key={s.value} name="sort" value={s.value}>
                  {s.label}
                </MenuItemRadio>
              ))}
            </MenuList>
          </MenuPopover>
        </Menu>
        <Menu
          checkedValues={{ filter: [p.filter] }}
          onCheckedValueChange={(_, d) => p.onFilter(d.checkedItems[0] as FilterMode)}
        >
          <MenuTrigger disableButtonEnhancement>
            <ToolbarButton className={p.filter !== "all" ? "list-tool on" : "list-tool"} icon={<Icon name="filter" size={16} />}>
              {t("Filtrer")}
            </ToolbarButton>
          </MenuTrigger>
          <MenuPopover>
            <MenuList>
              {FILTERS.map((f) => (
                <MenuItemRadio key={f.value} name="filter" value={f.value}>
                  {f.label}
                </MenuItemRadio>
              ))}
            </MenuList>
          </MenuPopover>
        </Menu>
      </div>

      {p.searchMode ? (
        <>
        <div className="list-header search-header">
          <Text weight="semibold" size={400} truncate wrap={false} title={p.searchMode.query}>
            {p.savedSearchName ?? t("Résultats pour « {query} »", { query: p.searchMode.query })}
          </Text>
          <span className="list-account">
            {p.searchMode.searching
              ? t("Recherche sur les serveurs…")
              : p.searchMode.more
                ? t("Plus de {n} trouvés", { n: p.messages.length })
                : p.messages.length > 1
                  ? t("{n} trouvés", { n: p.messages.length })
                  : t("{n} trouvé", { n: p.messages.length })}
          </span>
          {p.searchMode.searching && <LibrixSpinner className="list-sync" size={14} aria-label={t("Recherche")} />}
          {p.onSaveSearch && (
            <button type="button" className="search-close" onClick={p.onSaveSearch} title={t("Enregistrer cette recherche")} aria-label={t("Enregistrer cette recherche")}>
              <Icon name="save" size={16} />
            </button>
          )}
          <button type="button" className="search-close" onClick={p.onCloseSearch} title={t("Revenir au dossier (Échap)")}>
            <Icon name="close" size={16} />
          </button>
        </div>
        {(p.searchMode.withoutBody ?? 0) > 0 && (
          <div className="search-note" role="note">
            {p.searchMode.withoutBody === 1
              ? t("Un message n'a pas son contenu sur cet ordinateur : ici, seuls son objet, son expéditeur et ses destinataires sont parcourus.")
              : t("{n} messages n'ont pas leur contenu sur cet ordinateur : ici, seuls leur objet, leur expéditeur et leurs destinataires sont parcourus.", {
                  n: (p.searchMode.withoutBody ?? 0).toLocaleString(),
                })}
          </div>
        )}
        </>
      ) : (
      <div className="list-header">
        <Text weight="semibold" size={400} truncate wrap={false}>
          {p.folder?.name ?? ""}
        </Text>
        {p.account && (
          <span className="list-account">
            <span className="account-dot" style={{ background: p.account.color }} />
            {p.account.name}
          </span>
        )}
        {unified && (
          <span className="list-account">
            <span className="unified-dots">
              {p.accounts.slice(0, 3).map((a) => (
                <span key={a.id} className="account-dot" style={{ background: a.color }} />
              ))}
            </span>
            {t("Tous les comptes")}
          </span>
        )}
      </div>
      )}

      <div className="list-scroll-wrap" ref={wrapRef}>
      <div
        className="list-scroll"
        role="listbox"
        aria-multiselectable="true"
        aria-label={t("Messages")}
        tabIndex={0}
        aria-activedescendant={active !== null ? rowId(active) : undefined}
        onKeyDown={(e) => {
          const index = active === null ? -1 : order.findIndex((m) => m.id === active);
          const go = (i: number) => {
            const m = order[Math.max(0, Math.min(order.length - 1, i))];
            if (!m) return;
            e.preventDefault();
            actions.select(m.id, e.shiftKey ? "range" : "single");
            reveal(m.id);
          };
          const current = index >= 0 ? order[index] : undefined;
          switch (e.key) {
            case "ArrowDown":
              go(index + 1);
              break;
            case "ArrowUp":
              go(index < 0 ? 0 : index - 1);
              break;
            case "Home":
              go(0);
              break;
            case "End":
              go(order.length - 1);
              break;
            case "PageDown":
              go(index + 10);
              break;
            case "PageUp":
              go(index - 10);
              break;
            case " ":
              if (current) {
                e.preventDefault();
                actions.select(current.id, e.ctrlKey || e.metaKey ? "toggle" : "single");
              }
              break;
            case "Enter":
              if (current) {
                e.preventDefault();
                p.onOpen(current);
              }
              break;
            case "ContextMenu":
            case "F10":
              if (current && (e.key === "ContextMenu" || e.shiftKey)) {
                e.preventDefault();
                const r = document.getElementById(rowId(current.id))?.getBoundingClientRect();
                setMenu({ m: current, x: (r?.left ?? 0) + 40, y: r?.bottom ?? 0 });
              }
              break;
            case "a":
              if (e.ctrlKey || e.metaKey) {
                e.preventDefault();
                p.onSelectAll(true);
              }
              break;
          }
        }}
        ref={scrollRef}
        onScroll={showRail}
      >
        {!searching && p.loading && p.messages.length === 0 && (
          <LibrixSpinner className="list-loading" size={22} label={t("Synchronisation…")} />
        )}
        {searching && p.searchMode?.searching && p.messages.length === 0 && (
          <LibrixSpinner className="list-loading" size={22} label={t("Recherche dans tous les dossiers…")} />
        )}
        {(searching ? !p.searchMode?.searching : !p.loading) && p.messages.length === 0 && (
          <div className="list-empty">
            {searching || filtering ? t("Aucun résultat.") : t("Aucun élément dans ce dossier.")}
          </div>
        )}

        {/* Lot VT1 : seules les lignes visibles sont dessinées, à leur place dans toute la hauteur de la liste. */}
        {items.length > 0 && (
          <div className="list-window" style={{ height: virtualizer.getTotalSize() }}>
            {virtualizer.getVirtualItems().map((v) => {
              const item = items[v.index];
              if (!item) return null;
              return (
                <div key={v.key} data-index={v.index} ref={virtualizer.measureElement} className="list-slot" style={{ transform: `translateY(${v.start}px)` }}>
                  {item.kind === "label" ? (
                    <div className="group-label">{item.label}</div>
                  ) : (
                    <Row
                      m={item.m}
                      selected={selectedSet.has(item.m.id)}
                      active={item.m.id === active}
                      selectionSize={p.selectedIds.length}
                      ownerColor={unified ? accountById.get(item.m.accountId)?.color : undefined}
                      ownerName={unified ? accountById.get(item.m.accountId)?.name : undefined}
                      folderText={searching ? p.folderLabel(item.m.folderId) : undefined}
                      thread={p.threads?.get(item.m.id)}
                      labels={p.labelViews}
                      actions={actions}
                      stamp={stamp}
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
      {years.length > 1 && (
        <nav className="year-rail" aria-label={t("Aller à une année")}>
          {years.map((y) => (
            <button
              key={y.year}
              type="button"
              aria-current={y.year === currentYear ? "true" : undefined}
              onClick={() => virtualizer.scrollToIndex(y.index, { align: "start" })}
            >
              {y.year}
            </button>
          ))}
          <button
            type="button"
            className="year-rail-end"
            aria-label={p.sort === "date-asc" ? t("Le plus récent") : t("Le plus ancien")}
            title={p.sort === "date-asc" ? t("Le plus récent") : t("Le plus ancien")}
            onClick={() => virtualizer.scrollToIndex(items.length - 1, { align: "end" })}
          >
            <Icon name="chevron-down" size={20} />
          </button>
        </nav>
      )}
      </div>
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menuItems(menu.m)} onClose={() => setMenu(null)} />}
    </section>
  );
}
