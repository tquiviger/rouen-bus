// Compte les champs `entity` (numéro 2) d'un FeedMessage GTFS-RT, sans dépendance.
// Un flux sans alerte peut répondre 200 avec un simple `header` : 0 entité.
// Usage : node scripts/count-feed-entities.mjs <fichier.pb>
import { readFileSync } from "node:fs";

const HEADER_FIELD = 1;
const ENTITY_FIELD = 2;
const LENGTH_DELIMITED = 2;

function readVarint(bytes, start) {
  let value = 0;
  let shift = 0;
  let pos = start;
  while (true) {
    if (pos >= bytes.length) throw new Error("varint tronqué");
    const byte = bytes[pos++];
    value += (byte & 0x7f) * 2 ** shift;
    if (byte < 0x80) return { value, pos };
    shift += 7;
    if (shift > 63) throw new Error("varint trop long");
  }
}

export function countEntities(bytes) {
  let count = 0;
  let pos = 0;
  while (pos < bytes.length) {
    const key = readVarint(bytes, pos);
    const field = Math.floor(key.value / 8);
    const wireType = key.value % 8;
    // Tout producteur GTFS-RT écrit le header en premier. Sans cette garde, une page
    // HTML d'erreur peut se lire comme des entités et consommer le commentaire unique.
    if (pos === 0 && (field !== HEADER_FIELD || wireType !== LENGTH_DELIMITED)) {
      throw new Error("pas un FeedMessage GTFS-RT : le premier champ n'est pas le header");
    }
    pos = key.pos;
    if (wireType === 0) {
      pos = readVarint(bytes, pos).pos;
    } else if (wireType === 1) {
      pos += 8;
    } else if (wireType === 2) {
      const length = readVarint(bytes, pos);
      pos = length.pos + length.value;
      if (field === ENTITY_FIELD) count++;
    } else if (wireType === 5) {
      pos += 4;
    } else {
      throw new Error(`type de champ protobuf inattendu : ${wireType}`);
    }
    if (pos > bytes.length) throw new Error("message protobuf tronqué");
  }
  return count;
}

if (import.meta.main) {
  const path = process.argv[2];
  if (!path) throw new Error("usage : node scripts/count-feed-entities.mjs <fichier.pb>");
  console.log(countEntities(readFileSync(path)));
}
