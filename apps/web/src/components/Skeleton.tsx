import type { ReactNode } from "react";
import styles from "./Skeleton.module.css";

export type SkeletonProps = {
  children: ReactNode;
  /** false quand l'écran annonce déjà le chargement dans sa propre zone live. */
  announce?: boolean | undefined;
};

/**
 * Silhouette d'un écran en chargement. Elle occupe sa place dès le rendu mais ses formes ne se
 * montrent qu'après un court délai (CSS) : un chargement rapide ne clignote pas. Le texte annoncé
 * reste hors de ce délai, sinon un lecteur d'écran le lirait en retard ou jamais.
 */
export function Skeleton({ children, announce = true }: SkeletonProps) {
  return (
    <div role={announce ? "status" : undefined}>
      {announce && <span className="visually-hidden">Chargement…</span>}
      <div aria-hidden="true" className={styles.shapes}>
        {children}
      </div>
    </div>
  );
}

export type BoneProps = {
  width?: string;
  /** Hauteur de la ligne de texte imitée ; 1lh par défaut. */
  height?: string;
};

/** Une forme grise à la place d'un texte ou d'un contrôle. */
export function Bone({ width, height }: BoneProps) {
  return <span className={styles.bone} style={{ width, height }} />;
}

/** Titre d'écran, à la taille du h1 de Page. */
function TitleBones({ badge = false, subtitle = false }: { badge?: boolean; subtitle?: boolean }) {
  return (
    <div className={styles.heading}>
      <div className={styles.title}>
        {badge && <Bone width="3.5rem" />}
        <Bone width="min(60%, 22rem)" />
      </div>
      {subtitle && <Bone width="6rem" />}
    </div>
  );
}

function TabBones() {
  return (
    <div className={styles.tabs}>
      <Bone width="4rem" />
      <Bone width="5rem" />
    </div>
  );
}

/** Lignes d'une liste séparée par des filets (List), comme les résultats de recherche. */
export function RowsSkeleton({ rows, announce }: { rows: number; announce?: boolean }) {
  return (
    <Skeleton announce={announce}>
      <ul className={styles.rows}>
        {Array.from({ length: rows }, (_, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: formes identiques, jamais réordonnées.
          <li key={index} className={styles.row}>
            <Bone width="2.5rem" />
            <Bone width={index % 2 === 0 ? "55%" : "40%"} />
          </li>
        ))}
      </ul>
    </Skeleton>
  );
}

/** Écran ligne : titre et pastille, encadré De / Vers, onglets, parcours. */
export function LineSkeleton() {
  return (
    <Skeleton>
      <div className={styles.page}>
        <TitleBones badge />
        <div className={styles.box}>
          <Bone width="70%" />
          <Bone width="55%" />
        </div>
        <div>
          <TabBones />
          <ul className={styles.stops}>
            {Array.from({ length: 8 }, (_, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: formes identiques, jamais réordonnées.
              <li key={index} className={styles.stop}>
                <span className={styles.dot} />
                <Bone width={index % 3 === 0 ? "50%" : "38%"} />
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Skeleton>
  );
}

/** Écran arrêt : nom et commune, onglets, blocs de passages par ligne. */
export function StopSkeleton() {
  return (
    <Skeleton>
      <div className={styles.page}>
        <TitleBones subtitle />
        <div>
          <TabBones />
          <div className={styles.blocks}>
            {Array.from({ length: 3 }, (_, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: formes identiques, jamais réordonnées.
              <div key={index} className={styles.block}>
                <Bone width="2.5rem" height="1.75rem" />
                <Bone width="65%" />
                <Bone width="50%" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </Skeleton>
  );
}

/** Onglet Horaires : champ de date, légende, grille. */
export function TimetableSkeleton() {
  return (
    <Skeleton>
      <div className={styles.timetable}>
        <Bone width="14rem" height="2.75rem" />
        <Bone width="80%" />
        <div className={styles.grid}>
          {Array.from({ length: 8 }, (_, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: formes identiques, jamais réordonnées.
            <Bone key={index} width="100%" />
          ))}
        </div>
      </div>
    </Skeleton>
  );
}

/** Onglet Carte : une seule forme, à la taille du cadre qui l'entoure. */
export function MapSkeleton() {
  return (
    <Skeleton>
      <span className={styles.map} />
    </Skeleton>
  );
}

/** Cartes des favoris de l'accueil, une par favori : la page ne saute pas à leur arrivée. */
export function CardsSkeleton({ cards }: { cards: number }) {
  return (
    <Skeleton>
      <div className={styles.cards}>
        <Bone width="8rem" height="var(--text-label)" />
        {Array.from({ length: cards }, (_, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: formes identiques, jamais réordonnées.
          <div key={index} className={styles.card}>
            <Bone width="60%" height="1.75rem" />
            <Bone width="35%" />
            <Bone width="80%" />
          </div>
        ))}
      </div>
    </Skeleton>
  );
}

/** Carte isolée en attente, au milieu de cartes déjà chargées. */
export function CardSkeleton() {
  return (
    <Skeleton announce={false}>
      <div className={styles.cardBody}>
        <Bone width="80%" />
      </div>
    </Skeleton>
  );
}
