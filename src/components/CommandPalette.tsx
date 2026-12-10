// Palette de commandes (lot IFP) : dialogue de la bibliothèque (focus retenu,
// Échap, lecteurs d'écran), un champ de recherche et la liste des commandes.
import { Dialog, DialogSurface, Input } from "@fluentui/react-components";
import { useEffect, useId, useRef, useState } from "react";
import { t } from "../i18n";
import { Icon } from "../icons";
import { filterCommands, nextCommandIndex, type PaletteCommand } from "../palette";

interface Props {
  commands: PaletteCommand[];
  onClose: () => void;
}

export function CommandPalette({ commands, onClose }: Props) {
  const [query, setQuery] = useState("");
  const shown = filterCommands(commands, query);
  const [active, setActive] = useState(0);
  const current = Math.min(active, shown.length - 1);
  const listId = useId();
  const list = useRef<HTMLDivElement>(null);

  // La commande en cours reste visible quand on parcourt la liste aux flèches.
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [current, query]);

  const run = (command: PaletteCommand | undefined) => {
    if (!command || command.reason) return;
    onClose();
    // Après la fermeture : le focus est rendu à la fenêtre avant que la commande n'agisse.
    window.setTimeout(command.run, 50);
  };

  return (
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface className="palette-surface" aria-label={t("Palette de commandes")}>
        <Input
          className="palette-input"
          data-initial-focus=""
          autoFocus
          role="combobox"
          aria-label={t("Rechercher une commande")}
          aria-expanded
          aria-controls={listId}
          aria-activedescendant={shown[current] ? `${listId}-${shown[current].id}` : undefined}
          aria-autocomplete="list"
          contentBefore={<Icon name="search" size={16} />}
          placeholder={t("Rechercher une commande")}
          value={query}
          onChange={(_, d) => {
            setQuery(d.value);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              setActive(nextCommandIndex(shown.length, current, e.key === "ArrowUp"));
            } else if (e.key === "Home" || e.key === "End") {
              if (shown.length === 0) return;
              e.preventDefault();
              setActive(e.key === "Home" ? 0 : shown.length - 1);
            } else if (e.key === "Enter") {
              e.preventDefault();
              run(shown[current]);
            }
          }}
        />
        <div className="palette-list" role="listbox" id={listId} aria-label={t("Commandes")} ref={list}>
          {shown.map((c, i) => (
            <div
              key={c.id}
              id={`${listId}-${c.id}`}
              role="option"
              tabIndex={-1}
              aria-selected={i === current}
              aria-disabled={c.reason ? true : undefined}
              className={i === current ? "palette-item active" : "palette-item"}
              title={c.reason}
              onMouseMove={() => i !== current && setActive(i)}
              // Le focus reste dans le champ : les flèches et Entrée continuent d'agir.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => run(c)}
              onKeyDown={(e) => e.key === "Enter" && run(c)}
            >
              <span className="palette-label">{c.label}</span>
              {c.reason && <span className="palette-reason">{c.reason}</span>}
              {c.keys && <kbd className="palette-keys">{c.keys}</kbd>}
            </div>
          ))}
          {shown.length === 0 && <p className="palette-empty muted">{t("Aucune commande ne correspond")}</p>}
        </div>
      </DialogSurface>
    </Dialog>
  );
}
