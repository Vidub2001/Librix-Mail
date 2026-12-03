// Tests de src/unsubscribe.ts (lot DS) : `npm test`, lancé par `make audit`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { UNSUBSCRIBED, unsubscribeOffer, unsubscribeTarget } from "../../src/unsubscribe.ts";

test("DS : bouton proposé seulement hors des indésirables, et une fois", () => {
  assert.equal(unsubscribeOffer({ unsubscribe: "one-click" }, [], "inbox"), "one-click");
  assert.equal(unsubscribeOffer({ unsubscribe: "mail" }, undefined, "custom"), "mail");
  assert.equal(unsubscribeOffer({ unsubscribe: "" }, [], "inbox"), null, "rien de proposé");
  assert.equal(unsubscribeOffer({ unsubscribe: "autre" }, [], "inbox"), null, "façon inconnue");
  for (const role of ["junk", "trash", "sent", "drafts"]) {
    assert.equal(unsubscribeOffer({ unsubscribe: "link" }, [], role), null, role);
  }
  assert.equal(unsubscribeOffer({ unsubscribe: "link" }, ["$librixunsubscribed"], "inbox"), null, "déjà fait, casse ignorée");
  assert.equal(UNSUBSCRIBED, "$LibrixUnsubscribed", "même mot-clé que le backend");
});

test("DS : ce que nomme la confirmation", () => {
  assert.equal(unsubscribeTarget("mail", "mailto:sortir%2Bliste@lettre.example?subject=stop"), "sortir+liste@lettre.example");
  assert.equal(unsubscribeTarget("link", "https://lettre.example/u/42?t=abc"), "lettre.example");
  assert.equal(unsubscribeTarget("mail", "mailto:%E0@x.fr"), "%E0@x.fr", "adresse mal codée gardée telle quelle");
});
