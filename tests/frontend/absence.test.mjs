// Tests de src/absence.ts (lot AB) : `npm test`, lancé par `make audit`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { answersOn, localDay } from "../../src/absence.ts";

test("AB : l'absence répond entre son premier et son dernier jour compris", () => {
  const note = { enabled: true, start: "2026-12-20", end: "2027-01-05" };
  assert.ok(!answersOn(note, "2026-12-19"));
  assert.ok(answersOn(note, "2026-12-20"));
  assert.ok(answersOn(note, "2027-01-05"));
  assert.ok(!answersOn(note, "2027-01-06"));
  assert.ok(answersOn({ enabled: true, start: "", end: "" }, "2030-01-01"), "sans dates : toujours");
  assert.ok(!answersOn({ ...note, enabled: false }, "2026-12-25"), "arrêtée");
});

test("AB : jour local au format des champs de date", () => {
  assert.equal(localDay(new Date(2026, 0, 5, 23, 30)), "2026-01-05");
});
