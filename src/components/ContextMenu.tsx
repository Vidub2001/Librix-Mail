import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";

export interface ContextMenuItem {
  label: string;
  icon?: ReactNode;
  danger?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  /** Raccourci clavier de la commande, rappelé à droite (« R », « Suppr »). */
  keys?: string;
  /** Le même raccourci pour `aria-keyshortcuts` (« R », « Delete »). */
  ariaKeys?: string;
  /**
   * Sous-menu ouvert à droite au survol de l'entrée (lot Q : « Déplacer
   * vers… ») ; reçoit de quoi fermer tout le menu une fois le choix fait.
   */
  panel?: (close: () => void) => ReactNode;
}

/** Vrai pour la touche Menu ou Maj+F10 : ouverture du menu contextuel au clavier. */
export function isMenuKey(e: { key: string; shiftKey: boolean }): boolean {
  return e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey);
}

/**
 * De quoi ouvrir le menu contextuel d'un élément (lot IF3) : au clic droit,
 * sous le curseur ; à la touche Menu ou Maj+F10, sous l'élément.
 */
export function menuTriggers(open: (x: number, y: number) => void) {
  return {
    onContextMenu: (e: ReactMouseEvent<HTMLElement>) => {
      e.preventDefault();
      e.stopPropagation();
      open(e.clientX, e.clientY);
    },
    onKeyDown: (e: ReactKeyboardEvent<HTMLElement>) => {
      if (!isMenuKey(e)) return;
      e.preventDefault();
      e.stopPropagation();
      const box = e.currentTarget.getBoundingClientRect();
      open(box.left + 24, box.bottom);
    },
  };
}

interface Props {
  x: number;
  y: number;
  items: ContextMenuItem[];
  onClose: () => void;
}

/** Menu contextuel (clic droit), placé au curseur et gardé dans la fenêtre. */
export function ContextMenu({ x, y, items, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef(new Map<string, HTMLButtonElement>());
  const [pos, setPos] = useState({ left: x, top: y });
  /** Entrée dont le sous-menu est ouvert. */
  const [open, setOpen] = useState<string | null>(null);
  const [panelPos, setPanelPos] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    setPos({
      left: Math.min(x, window.innerWidth - width - 8),
      top: Math.min(y, window.innerHeight - height - 8),
    });
  }, [x, y]);

  // Sous-menu à droite du menu, à hauteur de son entrée ; à gauche s'il
  // sortirait de la fenêtre. Près du bas de la fenêtre, il s'ouvre vers le
  // haut, son bas aligné sur l'entrée, pour rester visible en entier (lot RC1).
  // Replacé quand sa taille change (liste des dossiers chargée, recherche).
  useLayoutEffect(() => {
    const menu = ref.current;
    const panel = panelRef.current;
    const item = open ? itemRefs.current.get(open) : undefined;
    if (!menu || !panel || !item) {
      setPanelPos(null);
      return;
    }
    const place = () => {
      const m = menu.getBoundingClientRect();
      const it = item.getBoundingClientRect();
      const { width, height } = panel.getBoundingClientRect();
      const right = m.right - 4;
      const left = right + width > window.innerWidth - 8 ? Math.max(8, m.left - width + 4) : right;
      const down = it.top - 4;
      const top = down + height <= window.innerHeight - 8 ? down : Math.max(8, it.bottom + 4 - height);
      setPanelPos((prev) => (prev && prev.left === left - m.left && prev.top === top - m.top ? prev : { left: left - m.left, top: top - m.top }));
    };
    place();
    const watch = new ResizeObserver(place);
    watch.observe(panel);
    return () => watch.disconnect();
  }, [open, pos]);

  useEffect(() => {
    const close = (e: Event) => {
      if (e.type === "keydown" && (e as KeyboardEvent).key !== "Escape") return;
      if (e.type === "mousedown" && ref.current?.contains(e.target as Node)) return;
      onClose();
    };
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", close);
    window.addEventListener("blur", close);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", close);
      window.removeEventListener("blur", close);
      window.removeEventListener("resize", close);
    };
  }, [onClose]);

  const openItem = items.find((item) => item.label === open && item.panel && !item.disabled);

  // Clavier (lot IF2) : le focus entre dans le menu à l'ouverture et revient
  // d'où il venait à la fermeture.
  // L'origine est notée une seule fois, hors du menu : en mode strict de
  // développement l'effet tourne deux fois, et la seconde fois le focus est
  // déjà sur une commande du menu.
  const origin = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const active = document.activeElement;
    if (origin.current === null && active instanceof HTMLElement && !ref.current?.contains(active)) origin.current = active;
    enabledItems()[0]?.focus();
    return () => {
      // Seulement si rien d'autre n'a pris le focus entre-temps (champ de renommage, dialogue).
      // Le menu peut être encore à l'écran (mode strict) : on ne rend le focus qu'une fois qu'il en est sorti.
      const now = document.activeElement;
      const menuGone = !ref.current?.isConnected;
      if (menuGone && origin.current?.isConnected && (now === null || now === document.body)) origin.current.focus();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Entrées atteignables, dans l'ordre du menu. */
  function enabledItems(): HTMLButtonElement[] {
    return [...(ref.current?.querySelectorAll<HTMLButtonElement>(":scope > .context-item:not(:disabled)") ?? [])];
  }

  /** Flèches, Début, Fin dans le menu ; → ouvre un sous-menu, ← le referme ; Tab ferme le menu. */
  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    const inPanel = panelRef.current?.contains(target) ?? false;
    if (e.key === "Tab") {
      e.preventDefault();
      onClose();
      return;
    }
    if (inPanel) {
      // Le sous-menu garde ses propres touches ; ← revient à son entrée, hors d'un champ de saisie.
      if (e.key === "ArrowLeft" && !target.closest("input, textarea, select")) {
        e.preventDefault();
        const back = open ? itemRefs.current.get(open) : undefined;
        setOpen(null);
        back?.focus();
      }
      return;
    }
    // Lettre tapée alors qu'un sous-menu à champ de saisie est ouvert (Déplacer) :
    // elle va dans ce champ, sans avoir à cliquer dedans d'abord.
    if (openItem?.panel && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const field = panelRef.current?.querySelector<HTMLInputElement | HTMLTextAreaElement>("input:not([disabled]), textarea:not([disabled])");
      if (field) {
        // Focus déplacé avant la saisie : le caractère entre dans le champ.
        field.focus();
        return;
      }
    }
    const list = enabledItems();
    const at = list.indexOf(target as HTMLButtonElement);
    const go = (i: number) => {
      e.preventDefault();
      list[(i + list.length) % list.length]?.focus();
    };
    switch (e.key) {
      case "ArrowDown":
        return go(at + 1);
      case "ArrowUp":
        return go(at < 0 ? list.length - 1 : at - 1);
      case "Home":
        return go(0);
      case "End":
        return go(list.length - 1);
      case "ArrowRight": {
        const item = items.find((x) => itemRefs.current.get(x.label) === target);
        if (!item?.panel) return;
        e.preventDefault();
        setOpen(item.label);
        // Le sous-menu est dessiné au tour suivant : le focus y entre alors.
        requestAnimationFrame(() =>
          panelRef.current
            ?.querySelector<HTMLElement>("button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex='-1'])")
            ?.focus(),
        );
        return;
      }
    }
  };

  return (
    <div
      ref={ref}
      className="context-menu"
      role="menu"
      tabIndex={-1}
      style={pos}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={onKeyDown}
    >
      {items.map((item) => (
        <button
          key={item.label}
          ref={(el) => {
            if (el) itemRefs.current.set(item.label, el);
            else itemRefs.current.delete(item.label);
          }}
          type="button"
          role="menuitem"
          aria-haspopup={item.panel ? "true" : undefined}
          aria-expanded={item.panel ? open === item.label : undefined}
          className={[
            "context-item",
            item.danger ? "danger" : "",
            item.panel ? "has-panel" : "",
            open === item.label ? "open" : "",
          ]
            .filter(Boolean)
            .join(" ")}
          disabled={item.disabled}
          aria-keyshortcuts={item.ariaKeys}
          onMouseEnter={() => setOpen(item.panel ? item.label : null)}
          onClick={() => {
            if (item.panel) {
              setOpen(item.label);
              return;
            }
            onClose();
            item.onClick?.();
          }}
        >
          <span className="context-icon">{item.icon}</span>
          <span className="context-label">{item.label}</span>
          {item.keys && <span className="context-keys" aria-hidden="true">{item.keys}</span>}
          {item.panel && <span className="context-chevron" aria-hidden="true">›</span>}
        </button>
      ))}
      {openItem?.panel && (
        <div
          ref={panelRef}
          className="context-panel"
          style={panelPos ?? { visibility: "hidden" }}
          onMouseEnter={() => setOpen(openItem.label)}
        >
          {openItem.panel(onClose)}
        </div>
      )}
    </div>
  );
}
