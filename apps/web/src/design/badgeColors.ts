import { parseHex, type Rgb, ratio, toHex } from "./contrast.ts";

/** Couleurs d'une ligne telles que publiées dans `routes.txt` : hexadécimal sans dièse, parfois vide. */
export type LineColors = {
  color: string;
  textColor: string;
};

export type BadgeColors = {
  background: string;
  text: string;
};

/** Seuil WCAG AA pour du texte de taille normale. */
export const BADGE_MIN_CONTRAST = 4.5;

const BLACK: Rgb = [0, 0, 0];
const WHITE: Rgb = [1, 1, 1];

function isHexColor(value: string): boolean {
  return /^#?[0-9a-f]{6}$/i.test(value);
}

function mix(from: Rgb, to: Rgb, t: number): Rgb {
  return from.map((c, i) => c + ((to[i] ?? 0) - c) * t) as unknown as Rgb;
}

/**
 * Couleurs d'affichage d'une pastille de ligne. La paire GTFS est gardée si elle atteint 4,5:1.
 * Sinon le texte est gardé et le fond glisse vers le noir (texte clair) ou le blanc (texte foncé)
 * jusqu'au seuil : la teinte reste celle du réseau.
 * Un fond vide ou mal formé devient blanc (défaut GTFS). Un texte vide ou mal formé devient noir ou
 * blanc selon le fond : le noir imposé par le GTFS forcerait à éclaircir un fond foncé.
 */
export function badgeColors({ color, textColor }: LineColors): BadgeColors {
  const background = isHexColor(color) ? parseHex(color) : WHITE;
  const text = isHexColor(textColor)
    ? parseHex(textColor)
    : ratio(background, BLACK) >= ratio(background, WHITE)
      ? BLACK
      : WHITE;
  // Le pôle le plus éloigné du texte, et non du fond : un fond blanc sous un texte blanc doit foncer.
  const target: Rgb = ratio(text, BLACK) >= ratio(text, WHITE) ? BLACK : WHITE;

  let corrected = background;
  // Le contraste est mesuré après arrondi à 8 bits, pour que la valeur affichée passe le seuil.
  for (let step = 0; step <= 255; step++) {
    corrected = parseHex(toHex(mix(background, target, step / 255)));
    if (ratio(corrected, text) >= BADGE_MIN_CONTRAST) break;
  }
  return { background: toHex(corrected), text: toHex(text) };
}
