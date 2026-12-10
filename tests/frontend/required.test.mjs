// Champs obligatoires d'un formulaire (lot IF6).
import { test } from "node:test";
import assert from "node:assert/strict";

const { incomplete, isMissing, missingReason, requiredFields } = await import("../../src/required.ts");
const { t } = await import("../../src/i18n.ts");

test("IF6 : valeur absente, texte vide ou nombre nul", () => {
  assert.equal(isMissing(""), true);
  assert.equal(isMissing("   "), true);
  assert.equal(isMissing(null), true);
  assert.equal(isMissing(undefined), true);
  assert.equal(isMissing("a"), false);
  assert.equal(isMissing(0), true, "port à 0");
  assert.equal(isMissing(993), false);
  assert.equal(isMissing(NaN), true);
});

test("IF6 : le bouton dit ce qui manque, dans l'ordre du formulaire et sans doublon", () => {
  const req = requiredFields();
  assert.deepEqual(req.field("", "Adresse e-mail"), { label: "Adresse e-mail", required: true });
  req.field("Perso", "Nom affiché du compte");
  req.field("", "Serveur", "IMAP — Serveur");
  req.field(0, "Port", "IMAP — Port");
  req.field("", "Serveur", "IMAP — Serveur");
  assert.deepEqual(req.missing, ["Adresse e-mail", "IMAP — Serveur", "IMAP — Port", "IMAP — Serveur"]);
  // Texte dans la langue du poste qui lance les tests.
  assert.deepEqual(req.submit(), {
    disabled: false,
    disabledFocusable: true,
    title: t("À remplir : {fields}", { fields: "Adresse e-mail, IMAP — Serveur, IMAP — Port" }),
  });
});

test("IF6 : formulaire complet, bouton actif ; envoi en cours, bouton inactif sans raison affichée", () => {
  const req = requiredFields();
  req.field("a@exemple.fr", "Adresse e-mail");
  assert.deepEqual(req.submit(), { disabled: false, disabledFocusable: false, title: undefined });
  assert.deepEqual(req.submit(true), { disabled: true, disabledFocusable: false, title: undefined });
  assert.equal(missingReason([]), undefined);
  assert.deepEqual(incomplete("Donnez un nom au groupe."), { disabled: false, disabledFocusable: true, title: "Donnez un nom au groupe." });
  assert.deepEqual(incomplete("Donnez un nom au groupe.", true), { disabled: true, disabledFocusable: false, title: undefined });
});
