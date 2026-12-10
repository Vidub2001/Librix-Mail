// Passage de zone en zone au clavier (lot IF2).
import { test } from "node:test";
import assert from "node:assert/strict";

const { ZONES, isZoneKey, nextZone } = await import("../../src/zones.ts");
const { SHORTCUTS } = await import("../../src/shortcuts.ts");

test("IF2 : F6 seule ou avec Maj, jamais avec Ctrl, Alt ou Cmd", () => {
  const key = (over = {}) => ({ key: "F6", ctrlKey: false, altKey: false, metaKey: false, ...over });
  assert.equal(isZoneKey(key()), true);
  assert.equal(isZoneKey(key({ ctrlKey: true })), false);
  assert.equal(isZoneKey(key({ altKey: true })), false);
  assert.equal(isZoneKey(key({ metaKey: true })), false);
  assert.equal(isZoneKey(key({ key: "F5" })), false);
});

test("IF2 : zone suivante et précédente, en boucle", () => {
  assert.equal(nextZone(0, 4, false), 1);
  assert.equal(nextZone(3, 4, false), 0, "après la dernière, la première");
  assert.equal(nextZone(0, 4, true), 3, "avant la première, la dernière");
  assert.equal(nextZone(2, 4, true), 1);
  assert.equal(nextZone(-1, 4, false), 0, "focus hors zone : on entre par la première");
  assert.equal(nextZone(-1, 4, true), 3, "ou par la dernière avec Maj");
  assert.equal(nextZone(0, 1, false), 0, "une seule zone");
  assert.equal(nextZone(-1, 0, false), -1, "aucune zone");
});

test("IF2 : zones dans l'ordre de lecture, raccourci dans la fenêtre d'aide", () => {
  assert.deepEqual(ZONES.slice(0, 4), [".navrail", ".folder-pane", ".pane.message-list", ".pane.reading"]);
  assert.ok(SHORTCUTS.some((s) => s.id === "zone" && s.aria === "F6"));
});
