import { badgeColors, type LineColors } from "../design/badgeColors.ts";
import styles from "./LineBadge.module.css";

export type LineBadgeProps = LineColors & {
  /** `route_short_name` du GTFS : F1, T4, Métro, Noctambus... */
  shortName: string;
  size?: "md" | "lg";
};

/** Pastille d'une ligne aux couleurs du réseau, corrigées pour atteindre 4,5:1. */
export function LineBadge({ shortName, color, textColor, size = "md" }: LineBadgeProps) {
  const { background, text } = badgeColors({ color, textColor });
  return (
    <span
      className={`${styles.badge} ${styles[size]}`}
      style={{ backgroundColor: background, color: text }}
    >
      <span className="visually-hidden">Ligne </span>
      {shortName}
    </span>
  );
}
