// Messages annoncés par une notification du bureau (lot IF7b) : la
// notification d'un compte est retirée quand plus aucun n'est en attente.
import { test } from "node:test";
import assert from "node:assert/strict";

const { Announced } = await import("../../src/rules.ts");

const message = (id, accountId, seen = false, folderId = `${accountId}:INBOX`) => ({ id, accountId, folderId, flags: { seen } });

test("IF7 : la notification d'un compte tombe quand tous ses messages annoncés sont lus ici", () => {
  const announced = new Announced();
  announced.add([message(1, "perso"), message(2, "perso"), message(3, "pro")]);
  assert.deepEqual(announced.folders().sort(), ["perso:INBOX", "pro:INBOX"]);
  assert.deepEqual(announced.forget([1]), [], "il en reste un pour ce compte");
  assert.deepEqual(announced.forget([2, 99]), ["perso"]);
  assert.deepEqual(announced.forget([2]), [], "déjà retirée : pas deux fois");
  assert.deepEqual(announced.folders(), ["pro:INBOX"]);
  assert.deepEqual(announced.forget([3]), ["pro"]);
  assert.deepEqual(announced.folders(), []);
});

test("IF7 : lus ailleurs ou partis de la boîte, constatés à la relecture du dossier", () => {
  const announced = new Announced();
  announced.add([message(1, "perso"), message(2, "perso"), message(3, "pro")]);
  // Boîte relue : 1 lu ailleurs, 2 toujours non lu.
  assert.deepEqual(announced.settle("perso:INBOX", [message(1, "perso", true), message(2, "perso")]), []);
  // 2 n'est plus dans la boîte (supprimé ou déplacé ailleurs).
  assert.deepEqual(announced.settle("perso:INBOX", []), ["perso"]);
  // La relecture d'un dossier ne dit rien des messages d'un autre.
  assert.deepEqual(announced.settle("perso:INBOX", []), []);
  assert.deepEqual(announced.folders(), ["pro:INBOX"]);
  assert.deepEqual(announced.settle("pro:INBOX", [message(3, "pro")]), [], "toujours non lu");
});

test("IF7 : un nouveau message après le retrait relance l'attente du compte", () => {
  const announced = new Announced();
  announced.add([message(1, "perso")]);
  assert.deepEqual(announced.forget([1]), ["perso"]);
  announced.add([message(2, "perso")]);
  assert.deepEqual(announced.forget([2]), ["perso"]);
});
