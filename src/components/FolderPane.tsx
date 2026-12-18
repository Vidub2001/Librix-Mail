import {
  Button,
  Menu,
  MenuItemRadio,
  MenuList,
  MenuPopover,
  MenuTrigger,
} from "@fluentui/react-components";
import { Icon } from "../icons";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from "react";
import type { Account, Folder } from "../types";
import { UNIFIED_ROLES, members, unifiedFolder, unifiedId } from "../unified";
import { ContextMenu, type ContextMenuItem } from "./ContextMenu";
import { loadGeneral, saveGeneral } from "../general";
import { FolderIcon } from "./FolderIcon";
import { LibrixSpinner } from "./LibrixSpinner";
import { folderTree } from "../folder-tree";
import { t } from "../i18n";
import { withKeys } from "../shortcuts";
import { FOLLOW_UP_ID } from "../follow-up";
import { searchEntryId, type SavedSearch } from "../saved-searches";

interface Props {
  accounts: Account[];
  folders: Folder[];
  selectedFolderId: string | null;
  /** Messages en cours de glisser-déposer (vide si aucun). */
  draggingIds: number[];
  /** Erreur de connexion par compte. */
  accountErrors: Record<string, string>;
  loading: boolean;
  /** Vue unifiée (dossiers spéciaux regroupés) ou comptes séparés. */
  unifiedView: boolean;
  onUnifiedViewChange: (unified: boolean) => void;
  onRetry: () => void;
  onAddAccount: () => void;
  onSelect: (folderId: string) => void;
  onCompose: () => void;
  /** Clic droit : nouveau dossier (à la racine du compte si `parent` est nul). */
  onCreateFolder: (accountId: string, parent: Folder | null) => void;
  onDeleteFolder: (folder: Folder) => void;
  onRenameFolder: (folder: Folder) => void;
  onMoveFolder: (folder: Folder) => void;
  /** Vider définitivement (corbeille, indésirables), éventuellement plusieurs comptes. */
  onEmptyFolders: (folders: Folder[], label: string) => void;
  /** Export du dossier en `.mbox`, import de `.eml` ou `.mbox` dans le dossier (lot E8a). */
  onExportFolder: (folder: Folder) => void;
  onImportMessages: (folder: Folder) => void;
  /** Pas de réseau : erreurs de connexion masquées, lecture depuis le cache. */
  offline: boolean;
  onDropMessages: (folderId: string, ids: number[]) => void;
  /** Messages programmés (lot W2) : entrée « À envoyer » affichée s'il y en a. */
  scheduledCount: number;
  /** Relances (lot RL) : entrée « À relancer » affichée s'il y en a ; `followUpDue` à échéance. */
  followUpCount: number;
  followUpDue: number;
  /** Recherches enregistrées (lot DR), sous les entrées particulières. */
  searches: SavedSearch[];
  onRenameSearch: (s: SavedSearch) => void;
  onDeleteSearch: (s: SavedSearch) => void;
}

/** Identifiant de l'entrée « À envoyer » (lot W2) : pas un dossier d'un compte. */
export const SCHEDULED_ID = "scheduled";

const STORAGE_KEY = "librix.folderPane";

/** Arrêt sur un dossier replié, pendant un glisser, avant qu'il s'ouvre (lot DO). */
export const DRAG_OPEN_DELAY_MS = 600;
/** Bande du haut et du bas du volet où il défile seul pendant un glisser (lot DO). */
const DRAG_SCROLL_EDGE = 32;

/** Sections et dossiers repliés, retrouvés au prochain lancement. */
function loadCollapsed(): Set<string> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}

/**
 * Compteur affiché : total des brouillons, non-lus ailleurs, rien pour les
 * envoyés ni pour les éléments supprimés (lot CE : leur total était lu comme
 * des non-lus, et lu ou non n'importe plus une fois un message supprimé).
 */
function count(f: Folder): number | null {
  if (f.role === "drafts") return f.total > 0 ? f.total : null;
  if (f.role === "sent" || f.role === "trash") return null;
  return f.unread > 0 ? f.unread : null;
}

/** Arborescence de tous les comptes, précédée des dossiers unifiés. */
export function FolderPane(p: Props) {
  const [collapsed, setCollapsed] = useState<Set<string>>(loadCollapsed);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  // Lot DO : dossiers, comptes et sections ouverts le temps d'un glisser de
  // messages, refermés à la fin (décision de Fabrice, 13 décembre 2026) ;
  // l'état replié enregistré n'est pas touché.
  const [dragOpened, setDragOpened] = useState<Set<string>>(() => new Set());
  const dragTimer = useRef<{ key: string; timer: number } | null>(null);
  const dragging = p.draggingIds.length > 0;
  // Un seul arrêt de tabulation dans l'arborescence, recalculé après chaque
  // rendu : le dossier sélectionné s'il est affiché, sinon le premier dossier
  // visible (dossier sélectionné dans un compte replié, ou aucun dossier
  // sélectionné). Les treeitem sont rendus avec tabIndex={-1}.
  const treeRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const rows = Array.from(treeRef.current?.querySelectorAll<HTMLElement>('[role="treeitem"]') ?? []);
    if (rows.length === 0) return;
    const stop = rows.find((r) => r.getAttribute("aria-selected") === "true") ?? rows[0];
    for (const r of rows) r.tabIndex = r === stop ? 0 : -1;
  });
  useEffect(() => {
    if (dragging) return;
    if (dragTimer.current) window.clearTimeout(dragTimer.current.timer);
    dragTimer.current = null;
    setDragOpened((set) => (set.size === 0 ? set : new Set()));
  }, [dragging]);
  useEffect(() => () => {
    if (dragTimer.current) window.clearTimeout(dragTimer.current.timer);
  }, []);

  /**
   * Ouvre `key` après un arrêt de `DRAG_OPEN_DELAY_MS` dessus. Passer sur une
   * autre entrée (`null` : une entrée qui ne s'ouvre pas) annule l'attente.
   */
  const armDragOpen = (key: string | null) => {
    if ((dragTimer.current?.key ?? null) === key) return;
    if (dragTimer.current) window.clearTimeout(dragTimer.current.timer);
    dragTimer.current = null;
    if (key === null) return;
    const timer = window.setTimeout(() => {
      dragTimer.current = null;
      setDragOpened((set) => new Set(set).add(key));
    }, DRAG_OPEN_DELAY_MS);
    dragTimer.current = { key, timer };
  };
  /** Le pointeur quitte vraiment l'entrée (pas pour l'un de ses enfants) : ouverture annulée. */
  const leaveDragOpen = (e: DragEvent<HTMLElement>, key: string) => {
    if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) return;
    if (dragTimer.current?.key !== key) return;
    window.clearTimeout(dragTimer.current.timer);
    dragTimer.current = null;
  };
  /** Replié, et pas ouvert le temps du glisser. */
  const folded = (key: string) => collapsed.has(key) && !dragOpened.has(key);
  const [menu, setMenu] = useState<{ x: number; y: number; items: ContextMenuItem[] } | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify([...collapsed]));
    } catch {
      // stockage indisponible : l'état repart par défaut au prochain lancement
    }
  }, [collapsed]);

  const toggle = (id: string) =>
    setCollapsed((set) => {
      const next = new Set(set);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  // Les dossiers unifiés sont repliés tant qu'on ne les a pas ouverts.
  const isOpen = (key: string, defaultOpen = true) => dragOpened.has(key) || (collapsed.has(key) ? !defaultOpen : defaultOpen);

  /** Vue unifiée active (plusieurs comptes) : les dossiers non abonnés y sont masqués. */
  const unifiedActive = p.unifiedView && p.accounts.length > 1;

  /** Abonné, ou parent d'un dossier abonné (comme Thunderbird). */
  const tree = useMemo(() => folderTree(p.folders), [p.folders]);
  const folderById = tree.byId;

  const shown = (f: Folder): boolean => !unifiedActive || f.subscribed || tree.holdsSubscribed.has(f.id);

  const hasChildren = (f: Folder) => (tree.children.get(f.id) ?? []).some(shown);

  // Un dossier est visible si aucun de ses ancêtres n'est replié.
  const isVisible = (f: Folder): boolean => {
    let parent = f.parentId;
    while (parent) {
      if (folded(parent)) return false;
      parent = folderById.get(parent)?.parentId ?? null;
    }
    return true;
  };

  const accountById = new Map(p.accounts.map((a) => [a.id, a]));

  /** Clic droit sur un dossier réel. */
  const folderMenu = (f: Folder): ContextMenuItem[] => {
    const items: ContextMenuItem[] = [
      { label: t("Nouveau sous-dossier"), icon: <Icon name="folder-add" />, onClick: () => p.onCreateFolder(f.accountId, f) },
    ];
    if (f.role === "trash" || f.role === "junk") {
      items.push({
        label: t("Vider le dossier"),
        icon: <Icon name="empty-trash" />,
        danger: true,
        disabled: f.total === 0,
        onClick: () => p.onEmptyFolders([f], f.name),
      });
    }
    // Lot U2 : ce dossier en conversations ou à plat, si le réglage général les active.
    const general = loadGeneral();
    if (general.conversations) {
      const flat = general.flatFolders.includes(f.id);
      items.push({
        label: flat ? t("Afficher en conversations") : t("Afficher à plat, sans conversations"),
        icon: flat ? <Icon name="list-tree" /> : <Icon name="list-flat" />,
        onClick: () =>
          saveGeneral({ flatFolders: flat ? general.flatFolders.filter((id) => id !== f.id) : [...general.flatFolders, f.id] }),
      });
    }
    items.push(
      { label: t("Importer des messages (.eml, .mbox)…"), icon: <Icon name="import" />, onClick: () => p.onImportMessages(f) },
      { label: t("Exporter le dossier (.mbox)"), icon: <Icon name="export" />, disabled: f.total === 0, onClick: () => p.onExportFolder(f) },
    );
    if (f.role === "custom") {
      items.push(
        { label: t("Renommer…"), icon: <Icon name="rename" />, onClick: () => p.onRenameFolder(f) },
        { label: t("Déplacer vers…"), icon: <Icon name="move" />, onClick: () => p.onMoveFolder(f) },
      );
      items.push({
        label: t("Supprimer le dossier"),
        icon: <Icon name="delete" />,
        danger: true,
        onClick: () => p.onDeleteFolder(f),
      });
    }
    return items;
  };

  /** « Vider » seul (corbeille, indésirables), pour la partie unifiée. */
  const emptyMenu = (f: Folder): ContextMenuItem[] => folderMenu(f).filter((i) => i.label === t("Vider le dossier"));

  /** Clic droit sur un dossier unifié : vider tous les comptes d'un coup. */
  const unifiedMenu = (uf: Folder): ContextMenuItem[] =>
    uf.role === "trash" || uf.role === "junk"
      ? [
          {
            label: t("Vider (tous les comptes)"),
            icon: <Icon name="empty-trash" />,
            danger: true,
            disabled: uf.total === 0,
            onClick: () => p.onEmptyFolders(members(uf.id, p.folders), uf.name),
          },
        ]
      : [];

  const openMenu = (e: React.MouseEvent, items: ContextMenuItem[]) => {
    e.preventDefault();
    e.stopPropagation();
    if (items.length > 0) setMenu({ x: e.clientX, y: e.clientY, items });
  };

  /** `f` est-il dans la sous-arborescence de `root` (sans être `root`) ? */
  const isUnder = (f: Folder, root: Folder): boolean => {
    let parent = f.parentId;
    while (parent) {
      if (parent === root.id) return true;
      parent = folderById.get(parent)?.parentId ?? null;
    }
    return false;
  };

  /** Dossier spécial (réception, envoyés…) ou rangé dans un dossier spécial. */
  const inSpecial = (f: Folder): boolean => {
    let cur: Folder | undefined = f;
    while (cur) {
      if (cur.role !== "custom") return true;
      cur = cur.parentId ? folderById.get(cur.parentId) : undefined;
    }
    return false;
  };

  /** Ligne de dossier ; `dropId` : dossier réel qui reçoit les messages déposés. */
  const row = (opts: {
    key: string;
    folder: Folder;
    label: ReactNode;
    indent: number;
    dropId: string | null;
    expandable?: boolean;
    open?: boolean;
    onToggle?: () => void;
    /** Clé ouverte par un arrêt pendant un glisser (lot DO). */
    openKey?: string;
    icon: ReactNode;
    title?: string;
    menu?: ContextMenuItem[];
    /** Compteur affiché à la place de celui du dossier. */
    count?: number;
  }) => {
    const hint = opts.folder.subscribed ? opts.title : t("{name} — non abonné (masqué en vue unifiée)", { name: opts.folder.name });
    const { folder: f } = opts;
    const selected = f.id === p.selectedFolderId;
    const canDrop = p.draggingIds.length > 0 && opts.dropId !== null;
    const n = opts.count ?? count(f);
    const classes = [
      "folder-row",
      selected && "selected",
      f.unread > 0 && f.role !== "sent" && f.role !== "trash" && "has-unread",
      !f.subscribed && "unsubscribed",
      dropTarget === opts.key && "drop-target",
    ]
      .filter(Boolean)
      .join(" ");
    return (
      <div
        key={opts.key}
        role="treeitem"
        aria-selected={selected}
        aria-expanded={opts.expandable ? opts.open : undefined}
        // Un seul arrêt de tabulation pour l'arborescence, choisi par
        // l'effet de treeRef (dossier ouvert, sinon premier dossier visible) ;
        // les flèches passent d'un dossier à l'autre (relecture complète
        // n° 35, modèle « Tree View » des pratiques WAI-ARIA).
        tabIndex={-1}
        className={classes}
        style={{ paddingLeft: 12 + opts.indent * 16 }}
        title={hint}
        onContextMenu={(e) => openMenu(e, opts.menu ?? [])}
        onClick={() => p.onSelect(f.id)}
        onKeyDown={(e) => {
          const rows = Array.from(e.currentTarget.closest('[role="tree"]')?.querySelectorAll<HTMLElement>('[role="treeitem"]') ?? []);
          const here = rows.indexOf(e.currentTarget);
          const go = (target: HTMLElement | undefined) => {
            if (!target) return;
            e.preventDefault();
            target.focus();
          };
          switch (e.key) {
            case "Enter":
            case " ":
              e.preventDefault();
              p.onSelect(f.id);
              break;
            case "ArrowDown":
              go(rows[here + 1]);
              break;
            case "ArrowUp":
              go(rows[here - 1]);
              break;
            case "Home":
              go(rows[0]);
              break;
            case "End":
              go(rows[rows.length - 1]);
              break;
            case "ArrowRight":
              if (opts.expandable && !opts.open) {
                e.preventDefault();
                opts.onToggle?.();
              }
              break;
            case "ArrowLeft":
              if (opts.expandable && opts.open) {
                e.preventDefault();
                opts.onToggle?.();
              }
              break;
            case "ContextMenu":
            case "F10":
              if ((e.key === "ContextMenu" || e.shiftKey) && opts.menu && opts.menu.length > 0) {
                e.preventDefault();
                const r = e.currentTarget.getBoundingClientRect();
                setMenu({ x: r.left + 24, y: r.bottom, items: opts.menu });
              }
              break;
          }
        }}
        onDragOver={(e) => {
          // Dossier replié : s'ouvre après un arrêt, même si l'on ne peut pas y déposer.
          if (dragging) armDragOpen(opts.expandable && !opts.open && opts.openKey ? opts.openKey : null);
          if (!canDrop) return;
          e.preventDefault(); // autorise le dépôt
          e.dataTransfer.dropEffect = "move";
          if (dropTarget !== opts.key) setDropTarget(opts.key);
        }}
        onDragLeave={(e) => {
          if (opts.openKey) leaveDragOpen(e, opts.openKey);
          if (dropTarget === opts.key) setDropTarget(null);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDropTarget(null);
          if (canDrop && opts.dropId) p.onDropMessages(opts.dropId, p.draggingIds);
        }}
      >
        <span
          className="folder-chevron"
          aria-hidden
          onClick={(e) => {
            if (!opts.expandable) return;
            e.stopPropagation();
            opts.onToggle?.();
          }}
        >
          {opts.expandable && (opts.open ? <Icon name="chevron-down" size={16} /> : <Icon name="chevron-right" size={16} />)}
        </span>
        {opts.icon}
        <span className="folder-name">{opts.label}</span>
        {n !== null && <span className="folder-count">{n}</span>}
      </div>
    );
  };

  // Dossiers unifiés : utiles dès qu'il y a plusieurs comptes.
  const unified =
    p.unifiedView && p.accounts.length > 1
      ? UNIFIED_ROLES.map(({ role }) => unifiedFolder(unifiedId(role), p.folders)).filter(
          (f): f is Folder => f !== undefined,
        )
      : [];
  const unifiedOpen = isOpen("section:unified");

  return (
    <nav className="folder-pane" aria-label={t("Dossiers")}>
      <div className="folder-pane-header">
        <Button
          appearance="primary"
          className="compose-btn"
          icon={<Icon name="compose" />}
          onClick={p.onCompose}
          title={withKeys(t("Nouveau message"), "compose")}
          aria-keyshortcuts="Control+N"
        >
          {t("Nouveau courrier")}
        </Button>
        <span className="folder-pane-actions">
          {p.accounts.length > 1 && (
            <Menu
              positioning="below-end"
              checkedValues={{ view: [p.unifiedView ? "unified" : "accounts"] }}
              onCheckedValueChange={(_, d) => p.onUnifiedViewChange(d.checkedItems[0] === "unified")}
            >
              <MenuTrigger disableButtonEnhancement>
                <Button
                  appearance="subtle"
                  icon={<Icon name="more" />}
                  title={t("Affichage des dossiers")}
                  aria-label={t("Affichage des dossiers")}
                />
              </MenuTrigger>
              <MenuPopover>
                <MenuList>
                  <MenuItemRadio name="view" value="unified">
                    {t("Dossiers unifiés")}
                  </MenuItemRadio>
                  <MenuItemRadio name="view" value="accounts">
                    {t("Comptes séparés")}
                  </MenuItemRadio>
                </MenuList>
              </MenuPopover>
            </Menu>
          )}
          {/* Pendant une relecture : le tourbillon, et un clic en programme une autre juste après (lot P). */}
          <Button
            appearance="subtle"
            icon={p.loading ? <LibrixSpinner /> : <Icon name="sync" size={16} />}
            title={p.loading ? t("Actualisation des dossiers en cours") : t("Actualiser les dossiers")}
            aria-label={p.loading ? t("Actualisation des dossiers en cours") : t("Actualiser les dossiers")}
            aria-busy={p.loading}
            onClick={p.onRetry}
          />
        </span>
      </div>

      <div
        ref={treeRef}
        className="folder-scroll"
        role="tree"
        aria-label={t("Dossiers")}
        // Focalisable par programme seulement : Tab passe par le dossier sélectionné (tabIndex roulant des treeitem).
        tabIndex={-1}
        onDragOver={(e) => {
          // Lot DO : près du haut ou du bas, le volet défile seul pendant un glisser.
          if (!dragging) return;
          const box = e.currentTarget.getBoundingClientRect();
          if (e.clientY < box.top + DRAG_SCROLL_EDGE) e.currentTarget.scrollTop -= 12;
          else if (e.clientY > box.bottom - DRAG_SCROLL_EDGE) e.currentTarget.scrollTop += 12;
        }}
      >
        {!p.loading && p.accounts.length === 0 && (
          <div className="no-account">
            <p>{t("Aucun compte configuré.")}</p>
            <Button appearance="primary" onClick={p.onAddAccount}>
              {t("Ajouter un compte")}
            </Button>
          </div>
        )}

        {unified.length > 0 && (
          <section className="account-section unified-section">
            <button
              className="account-header"
              onClick={() => toggle("section:unified")}
              onDragOver={() => dragging && armDragOpen(unifiedOpen ? null : "section:unified")}
              onDragLeave={(e) => leaveDragOpen(e, "section:unified")}
              aria-expanded={unifiedOpen}
              title={t("Les dossiers de même type de tous les comptes, réunis")}
            >
              {unifiedOpen ? <Icon name="chevron-down" size={16} /> : <Icon name="chevron-right" size={16} />}
              <span className="unified-dots" aria-hidden>
                {p.accounts.slice(0, 3).map((a) => (
                  <span key={a.id} className="account-dot" style={{ background: a.color }} />
                ))}
              </span>
              <span className="account-name">{t("Dossiers unifiés")}</span>
            </button>

            {unifiedOpen &&
              unified.map((uf) => {
                const key = `unified:${uf.role}`;
                const open = isOpen(`open:${key}`, false);
                const parts = members(uf.id, p.folders);
                return [
                  row({
                    key,
                    folder: uf,
                    label: uf.name,
                    indent: 0,
                    dropId: null, // un dossier unifié n'a pas de compte : on dépose sur un de ses membres
                    expandable: true,
                    open,
                    onToggle: () => toggle(`open:${key}`),
                    openKey: `open:${key}`,
                    icon: <FolderIcon role={uf.role} />,
                    menu: unifiedMenu(uf),
                  }),
                  ...(open
                    ? parts.flatMap((f) => {
                        const a = accountById.get(f.accountId);
                        const memberOpen = !folded(f.id);
                        // Sous-dossiers du dossier de ce compte (ex. dossiers rangés dans la réception).
                        const children = memberOpen
                          ? p.folders.filter((x) => isUnder(x, f) && isVisible(x) && shown(x))
                          : [];
                        return [
                          row({
                            key: `${key}>${f.id}`,
                            folder: f,
                            label: a?.name ?? f.accountId,
                            indent: 1,
                            dropId: f.id,
                            expandable: hasChildren(f),
                            open: memberOpen,
                            onToggle: () => toggle(f.id),
                            openKey: f.id,
                            icon: <span className="account-dot unified-member-dot" style={{ background: a?.color }} />,
                            title: `${f.name} — ${a?.email ?? f.accountId}`,
                            // Vue unifiée : seulement « Vider » ; créer et supprimer se font sous le compte.
                            menu: emptyMenu(f),
                          }),
                          ...children.map((x) =>
                            row({
                              key: `${key}>${x.id}`,
                              folder: x,
                              label: x.name,
                              indent: 1 + x.depth - f.depth,
                              dropId: x.id,
                              expandable: hasChildren(x),
                              open: !folded(x.id),
                              onToggle: () => toggle(x.id),
                              openKey: x.id,
                              icon: <FolderIcon role={x.role} />,
                            }),
                          ),
                        ];
                      })
                    : []),
                ];
              })}
          </section>
        )}

        {/* Messages programmés (lot W2) : seulement s'il y en a. */}
        {p.scheduledCount > 0 &&
          row({
            key: SCHEDULED_ID,
            folder: {
              id: SCHEDULED_ID,
              accountId: "",
              name: t("À envoyer"),
              path: "",
              parentId: null,
              depth: 0,
              role: "custom",
              unread: 0,
              total: p.scheduledCount,
              subscribed: true,
            },
            label: t("À envoyer"),
            indent: 0,
            dropId: null,
            icon: <Icon name="scheduled" />,
            title: t("Messages programmés, envoyés à l'heure choisie"),
            count: p.scheduledCount,
          })}

        {/* Relances (lot RL) : seulement s'il y a des messages suivis ; le nombre compte ceux à relancer. */}
        {p.followUpCount > 0 &&
          row({
            key: FOLLOW_UP_ID,
            folder: {
              id: FOLLOW_UP_ID,
              accountId: "",
              name: t("À relancer"),
              path: "",
              parentId: null,
              depth: 0,
              role: "custom",
              unread: p.followUpDue,
              total: p.followUpCount,
              subscribed: true,
            },
            label: t("À relancer"),
            indent: 0,
            dropId: null,
            icon: <Icon name="outbox" />,
            title: t("Messages envoyés dont vous attendez une réponse"),
            count: p.followUpDue,
          })}

        {/* Recherches enregistrées (lot DR) : relancées à l'ouverture. */}
        {p.searches.map((s) =>
          row({
            key: searchEntryId(s),
            folder: {
              id: searchEntryId(s),
              accountId: s.accountId ?? "",
              name: s.name,
              path: "",
              parentId: null,
              depth: 0,
              role: "custom",
              unread: 0,
              total: 0,
              subscribed: true,
            },
            label: s.name,
            indent: 0,
            dropId: null,
            icon: <Icon name="search" />,
            title: s.accountId
              ? t("Recherche enregistrée : {query} ({account})", {
                  query: s.query,
                  account: p.accounts.find((a) => a.id === s.accountId)?.name ?? s.accountId,
                })
              : t("Recherche enregistrée : {query}", { query: s.query }),
            count: 0,
            menu: [
              { label: t("Renommer…"), icon: <Icon name="rename" />, onClick: () => p.onRenameSearch(s) },
              { label: t("Supprimer la recherche"), icon: <Icon name="delete" />, danger: true, onClick: () => p.onDeleteSearch(s) },
            ],
          }),
        )}

        {p.accounts.map((account) => {
          const open = isOpen(account.id);
          // Avec les dossiers unifiés, le compte ne liste que ses dossiers personnels,
          // comme Thunderbird : les dossiers spéciaux sont déjà regroupés plus haut.
          const folders = p.folders.filter(
            (f) => f.accountId === account.id && !(unified.length > 0 && inSpecial(f)) && shown(f),
          );
          return (
            <section key={account.id} className="account-section">
              <button
                className="account-header"
                onClick={() => toggle(account.id)}
                onDragOver={() => dragging && armDragOpen(open ? null : account.id)}
                onDragLeave={(e) => leaveDragOpen(e, account.id)}
                onContextMenu={(e) =>
                  openMenu(e, [
                    {
                      label: t("Nouveau dossier"),
                      icon: <Icon name="folder-add" />,
                      onClick: () => p.onCreateFolder(account.id, null),
                    },
                  ])
                }
                aria-expanded={open}
                title={account.email}
              >
                {open ? <Icon name="chevron-down" size={16} /> : <Icon name="chevron-right" size={16} />}
                <span className="account-dot" style={{ background: account.color }} />
                <span className="account-name">{account.name}</span>
              </button>

              {open && !p.offline && p.accountErrors[account.id] && (
                <div className="account-error" title={p.accountErrors[account.id]}>
                  <Icon name="warning" size={16} />
                  <span>{p.accountErrors[account.id]}</span>
                  <Button size="small" appearance="transparent" onClick={p.onRetry}>
                    {t("Réessayer")}
                  </Button>
                </div>
              )}

              {open && unified.length > 0 && folders.length === 0 && (p.offline || !p.accountErrors[account.id]) && (
                <div className="account-empty">{t("Aucun dossier personnel")}</div>
              )}

              {open &&
                folders.filter(isVisible).map((f) =>
                  row({
                    key: f.id,
                    folder: f,
                    label: f.name,
                    indent: f.depth,
                    dropId: f.id,
                    expandable: hasChildren(f),
                    open: !folded(f.id),
                    onToggle: () => toggle(f.id),
                    openKey: f.id,
                    icon: <FolderIcon role={f.role} />,
                    menu: folderMenu(f),
                  }),
                )}
            </section>
          );
        })}
      </div>
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={() => setMenu(null)} />}
    </nav>
  );
}
