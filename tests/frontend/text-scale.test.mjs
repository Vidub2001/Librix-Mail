// Taille du texte du système (lot IF5) : largeurs de colonnes qui suivent.
import { test } from "node:test";
import assert from "node:assert/strict";

const { PANE_WIDTHS, defaultPaneWidths, textScale } = await import("../../src/text-scale.ts");

test("IF5 : rapport de taille du texte, jamais sous 1", () => {
  assert.equal(textScale(16), 1);
  assert.equal(textScale(24), 1.5);
  assert.equal(textScale(12), 1, "un texte plus petit ne rétrécit pas les colonnes");
  assert.equal(textScale(NaN), 1);
});

test("IF5 : colonnes inchangées à taille normale, élargies avec le texte, bornées par la fenêtre", () => {
  assert.deepEqual(defaultPaneWidths(16, 1440), { ...PANE_WIDTHS });
  assert.deepEqual(defaultPaneWidths(24, 1920), { folder: 372, list: 576 }, "150 % sur un grand écran");
  assert.deepEqual(defaultPaneWidths(24, 1440), { folder: 317, list: 432 }, "bornées à 22 % et 30 % de la fenêtre");
  assert.deepEqual(defaultPaneWidths(24, 1000), { ...PANE_WIDTHS }, "à la largeur minimale, les largeurs normales");
});
