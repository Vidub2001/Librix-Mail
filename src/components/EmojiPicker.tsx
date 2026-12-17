// Sélecteur d'émoticônes de la rédaction (lot EM1) : recherche par nom,
// groupes, récentes, couleur de peau. Navigable au clavier : la recherche
// d'abord, flèche bas vers la grille, flèches dans la grille, Entrée pour
// insérer ; Échap ferme (le panneau qui le contient).
import { Input } from "@fluentui/react-components";
import { useEffect, useMemo, useRef, useState } from "react";
import { loadEmojis, rememberEmoji, recentEmojis, saveTone, savedTone, searchEmojis, withTone, type EmojiData, type EmojiEntry } from "../emoji";
import { t } from "../i18n";
import { LibrixSpinner } from "./LibrixSpinner";

/** Colonnes de la grille (flèches haut et bas). */
const COLUMNS = 9;

/** Émoticône montrée sur l'onglet de chaque groupe, dans l'ordre d'Unicode. */
const GROUP_ICONS = ["😀", "👋", "", "🐻", "🍔", "✈️", "⚽", "💡", "❤️", "🏁"];

/** Exemple de chaque couleur de peau, 0 : sans couleur. */
const TONE_SAMPLES = ["✋", "✋🏻", "✋🏼", "✋🏽", "✋🏾", "✋🏿"];

type Tab = "recent" | number;

interface Cell {
  emoji: string;
  label: string;
}

export function EmojiPicker({ onPick }: { onPick: (emoji: string) => void }) {
  const [data, setData] = useState<EmojiData | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [recent] = useState(recentEmojis);
  const [tab, setTab] = useState<Tab>(() => (recentEmojis().length > 0 ? "recent" : 0));
  const [tone, setTone] = useState(savedTone);
  const [active, setActive] = useState(0);
  const [hovered, setHovered] = useState<string | null>(null);
  const grid = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    loadEmojis()
      .then((d) => !cancelled && setData(d))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, []);

  /** Nom de chaque émoticône, variantes de couleur comprises (récentes). */
  const labels = useMemo(() => {
    const map = new Map<string, string>();
    for (const e of data?.emojis ?? []) {
      map.set(e.unicode, e.label);
      for (const s of Object.values(e.skins ?? {})) map.set(s, e.label);
    }
    return map;
  }, [data]);

  const cells: Cell[] = useMemo(() => {
    if (!data) return [];
    const cell = (e: EmojiEntry) => ({ emoji: withTone(e, tone), label: e.label });
    if (query.trim()) return searchEmojis(data.emojis, query).map(cell);
    if (tab === "recent") return recent.map((emoji) => ({ emoji, label: labels.get(emoji) ?? emoji }));
    return data.emojis.filter((e) => e.group === tab).map(cell);
  }, [data, query, tab, tone, recent, labels]);

  useEffect(() => setActive(0), [query, tab]);

  const pick = (emoji: string) => {
    rememberEmoji(emoji);
    onPick(emoji);
  };

  const focusCell = (index: number) => {
    const next = Math.max(0, Math.min(cells.length - 1, index));
    setActive(next);
    grid.current?.querySelector<HTMLButtonElement>(`[data-index="${next}"]`)?.focus();
  };

  const onGridKey = (e: React.KeyboardEvent) => {
    const moves: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: COLUMNS, ArrowUp: -COLUMNS };
    if (e.key in moves) {
      e.preventDefault();
      if (e.key === "ArrowUp" && active < COLUMNS) {
        grid.current?.closest(".emoji-picker")?.querySelector<HTMLInputElement>("input")?.focus();
        return;
      }
      focusCell(active + moves[e.key]);
    } else if (e.key === "Home") {
      e.preventDefault();
      focusCell(0);
    } else if (e.key === "End") {
      e.preventDefault();
      focusCell(cells.length - 1);
    }
  };

  const chooseTone = (n: number) => {
    setTone(n);
    saveTone(n);
  };

  const shown = hovered ?? cells[active]?.label ?? "";

  return (
    <div className="emoji-picker">
      <Input
        autoFocus
        value={query}
        onChange={(_, d) => setQuery(d.value)}
        placeholder={t("Rechercher une émoticône")}
        aria-label={t("Rechercher une émoticône")}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && cells.length > 0) {
            e.preventDefault();
            focusCell(0);
          } else if (e.key === "Enter" && cells.length > 0) {
            e.preventDefault();
            pick(cells[0].emoji);
          }
        }}
      />
      {!query.trim() && data && (
        <div className="emoji-tabs" role="tablist" aria-label={t("Groupes d'émoticônes")}>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "recent"}
            className={tab === "recent" ? "on" : ""}
            title={t("Récentes")}
            aria-label={t("Récentes")}
            onClick={() => setTab("recent")}
          >
            🕘
          </button>
          {data.groups.map((g) => (
            <button
              key={g.id}
              type="button"
              role="tab"
              aria-selected={tab === g.id}
              className={tab === g.id ? "on" : ""}
              title={g.label}
              aria-label={g.label}
              onClick={() => setTab(g.id)}
            >
              {GROUP_ICONS[g.id] || "•"}
            </button>
          ))}
        </div>
      )}
      <div
        ref={grid}
        className="emoji-grid"
        role="group"
        aria-label={query.trim() ? t("Résultats") : tab === "recent" ? t("Récentes") : (data?.groups.find((g) => g.id === tab)?.label ?? "")}
        onKeyDown={onGridKey}
        onMouseLeave={() => setHovered(null)}
      >
        {!data && !failed && <LibrixSpinner size={20} label={t("Chargement…")} />}
        {failed && <div className="emoji-empty">{t("Émoticônes indisponibles.")}</div>}
        {data && cells.length === 0 && (
          <div className="emoji-empty">{query.trim() ? t("Aucune émoticône ne correspond.") : t("Aucune émoticône récente.")}</div>
        )}
        {cells.map((c, i) => (
          <button
            key={`${c.emoji}-${i}`}
            type="button"
            data-index={i}
            tabIndex={i === active ? 0 : -1}
            title={c.label}
            aria-label={c.label}
            onFocus={() => setActive(i)}
            onMouseEnter={() => setHovered(c.label)}
            onClick={() => pick(c.emoji)}
          >
            {c.emoji}
          </button>
        ))}
      </div>
      <div className="emoji-footer">
        <span className="emoji-name" aria-hidden>
          {shown}
        </span>
        {data && (
          <div className="emoji-tones" role="radiogroup" aria-label={t("Couleur de peau")}>
            {TONE_SAMPLES.map((sample, n) => (
              <button
                key={sample}
                type="button"
                role="radio"
                aria-checked={tone === n}
                className={tone === n ? "on" : ""}
                title={n === 0 ? t("Sans couleur de peau") : data.skinTones[n - 1]}
                aria-label={n === 0 ? t("Sans couleur de peau") : data.skinTones[n - 1]}
                onClick={() => chooseTone(n)}
              >
                {sample}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
