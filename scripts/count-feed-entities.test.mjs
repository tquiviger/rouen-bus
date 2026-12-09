import assert from "node:assert/strict";
import { test } from "node:test";
import { countEntities } from "./count-feed-entities.mjs";

// header { gtfs_realtime_version: "2.0" }
const header = [0x0a, 0x05, 0x0a, 0x03, 0x32, 0x2e, 0x30];
const entity = (id) => [0x12, 0x03, 0x0a, 0x01, id.charCodeAt(0)];

test("un FeedMessage sans entité compte 0", () => {
  assert.equal(countEntities(Uint8Array.from(header)), 0);
});

test("compte chaque entité", () => {
  assert.equal(countEntities(Uint8Array.from([...header, ...entity("a"), ...entity("b")])), 2);
});

test("ignore les autres champs de premier niveau", () => {
  // champ 1000 (extension), varint
  assert.equal(countEntities(Uint8Array.from([...header, 0xc0, 0x3e, 0x01, ...entity("a")])), 1);
});

test("rejette une page HTML", () => {
  assert.throws(() => countEntities(new TextEncoder().encode("<!DOCTYPE html><p>Erreur</p>")));
});

test("rejette un message qui ne commence pas par le header", () => {
  assert.throws(() => countEntities(Uint8Array.from([...entity("a"), ...header])));
});

test("rejette un message tronqué", () => {
  assert.throws(() => countEntities(Uint8Array.from([...header, 0x12, 0x09, 0x0a])));
});
