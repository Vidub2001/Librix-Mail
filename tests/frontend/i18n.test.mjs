// Textes traduits : contexte d'une clé (après la version 0.7.0).
import { test } from "node:test";
import assert from "node:assert/strict";

const { t, withoutContext } = await import("../../src/i18n.ts");
const en = (await import("../../src/locales/en.ts")).default;
const es = (await import("../../src/locales/es.ts")).default;

test("contexte d'une clé : jamais affiché, et deux traductions pour un même mot français", () => {
  assert.equal(withoutContext("Annuler@@action"), "Annuler");
  assert.equal(withoutContext("Annuler"), "Annuler");
  // « Annuler » : fermer un dialogue, ou défaire une action.
  assert.equal(en["Annuler"], "Cancel");
  assert.equal(en["Annuler@@action"], "Undo");
  assert.equal(es["Annuler"], "Cancelar");
  assert.equal(es["Annuler@@action"], "Deshacer");
  // Quelle que soit la langue du test, le contexte ne sort pas à l'écran.
  assert.ok(!t("Annuler@@action").includes("@@"));
  // Clé à contexte sans traduction : le texte français, sans le contexte.
  assert.equal(t("Texte inconnu@@ailleurs"), "Texte inconnu");
});

test("aucune traduction ne laisse passer un contexte", () => {
  for (const [name, dict] of [["en", en], ["es", es]]) {
    for (const [key, text] of Object.entries(dict)) assert.ok(!text.includes("@@"), `${name} : ${key}`);
  }
});
