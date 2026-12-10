// Indicateur d'activité de Librix Mail (synchronisation, recherche,
// chargement) : un petit tourbillon de trois arcs qui tournent à des vitesses
// différentes, à la place de l'anneau générique de Fluent UI. Couleur
// d'accent du thème ; sans rotation si le système demande moins d'animations
// (styles.css, `.librix-spinner`).
import type { CSSProperties } from "react";

interface Props {
  /** Taille du dessin en pixels (16 par défaut, comme les icônes de la barre d'état). */
  size?: number;
  /**
   * Texte affiché à côté ; sans lui, `aria-label` nomme l'attente pour les
   * lecteurs d'écran. Sans l'un ni l'autre, l'indicateur est un décor : il
   * accompagne un texte qui dit déjà l'attente (bouton « Enregistrer »), et les
   * lecteurs d'écran l'ignorent au lieu d'annoncer un état sans nom (lot IF6d).
   */
  label?: string;
  "aria-label"?: string;
  className?: string;
}

export function LibrixSpinner({ size = 16, label, className, ...rest }: Props) {
  const style = { "--librix-size": `${size}px` } as CSSProperties;
  const name = label ? undefined : rest["aria-label"];
  const decorative = !label && !name;
  return (
    <span
      className={className ? `librix-spinner ${className}` : "librix-spinner"}
      role={decorative ? undefined : "status"}
      aria-label={name}
      aria-hidden={decorative || undefined}
      style={style}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <circle className="librix-arc librix-arc-outer" cx="12" cy="12" r="10" pathLength="100" />
        <circle className="librix-arc librix-arc-middle" cx="12" cy="12" r="6.5" pathLength="100" />
        <circle className="librix-arc librix-arc-inner" cx="12" cy="12" r="3" pathLength="100" />
      </svg>
      {label && <span className="librix-spinner-label">{label}</span>}
    </span>
  );
}
