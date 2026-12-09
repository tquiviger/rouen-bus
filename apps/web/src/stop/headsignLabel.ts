/** Mot entièrement en capitales : la girouette y écrit la commune (« Boulingrin ROUEN »). */
const UPPERCASE_WORD = /^[\p{Lu}][\p{Lu}'’.-]*$/u;
/** Noms qui ne situent rien sans leur commune (« Gare », « Mairie »). */
const GENERIC_PLACES = new Set([
  "abbaye",
  "collège",
  "école",
  "église",
  "gare",
  "lycée",
  "mairie",
  "place",
  "stade",
]);
const PARTICLES = new Set([
  "au",
  "aux",
  "d",
  "de",
  "des",
  "du",
  "en",
  "et",
  "l",
  "la",
  "le",
  "les",
  "lès",
  "lez",
  "sous",
  "sur",
]);

function titleCase(commune: string): string {
  return commune
    .toLowerCase()
    .replace(/[\p{L}]+/gu, (word, offset: number) =>
      offset > 0 && PARTICLES.has(word) ? word : word.charAt(0).toUpperCase() + word.slice(1),
    );
}

/**
 * Terminus lisible d'une girouette : sans la commune en capitales ni précision entre
 * parenthèses. La commune reste, en casse normale, derrière un nom commun seul (« Gare »).
 */
export function headsignLabel(headsign: string): string {
  const words = headsign
    .replace(/\s*\([^)]*\)\s*$/, "")
    .trim()
    .split(/\s+/);
  let end = words.length;
  while (end > 1 && UPPERCASE_WORD.test(words[end - 1] ?? "")) end -= 1;
  if (end === words.length) return words.join(" ");

  const name = words.slice(0, end);
  while (name.length > 1 && /^[-–|]$/.test(name.at(-1) ?? "")) name.pop();
  if (name.length > 1 || !GENERIC_PLACES.has(name[0]?.toLowerCase() ?? "")) return name.join(" ");
  return `${name.join(" ")} ${titleCase(words.slice(end).join(" "))}`;
}
