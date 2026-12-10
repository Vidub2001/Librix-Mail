// Flèches dans une liste (lot IF2).
import { test } from "node:test";
import assert from "node:assert/strict";

const { arrowTarget } = await import("../../src/roving.ts");

test("IF2 : ↑ ↓ Début Fin dans une liste, sans boucle", () => {
  assert.equal(arrowTarget("ArrowDown", 0, 3), 1);
  assert.equal(arrowTarget("ArrowDown", 2, 3), 2, "la dernière ligne reste la dernière");
  assert.equal(arrowTarget("ArrowUp", 2, 3), 1);
  assert.equal(arrowTarget("ArrowUp", 0, 3), 0, "la première reste la première");
  assert.equal(arrowTarget("Home", 2, 3), 0);
  assert.equal(arrowTarget("End", 0, 3), 2);
  assert.equal(arrowTarget("ArrowDown", -1, 3), 0, "focus hors de la liste : première ligne");
  assert.equal(arrowTarget("ArrowUp", -1, 3), 0);
  assert.equal(arrowTarget("Enter", 1, 3), null, "les autres touches ne déplacent pas");
  assert.equal(arrowTarget("ArrowDown", 0, 0), null, "liste vide");
});
