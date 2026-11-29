// Accusés de lecture reçus (lot AR).
import { test } from "node:test";
import assert from "node:assert/strict";

const { receiptAction } = await import("../../src/receipts.ts");

const m = (extra = {}) => ({ receiptTo: "marie@x.fr", receiptCheck: "", toList: ["Moi@Y.fr"], ccList: [], ...extra });

test("AR : demander, jamais, toujours, et les cas où l'on demande quand même", () => {
  assert.equal(receiptAction(m({ receiptTo: "" }), [], "always", "moi@y.fr", "inbox"), "none", "pas de demande");
  assert.equal(receiptAction(m(), [], "never", "moi@y.fr", "inbox"), "none");
  assert.equal(receiptAction(m(), [], "ask", "moi@y.fr", "inbox"), "ask");
  assert.equal(receiptAction(m(), [], "always", "moi@y.fr", "inbox"), "auto");
  assert.equal(receiptAction(m(), ["$mdnsent"], "ask", "moi@y.fr", "inbox"), "none", "déjà répondu ou refusé");
  assert.equal(receiptAction(m({ receiptCheck: "return-path" }), [], "always", "moi@y.fr", "inbox"), "ask", "adresse douteuse");
  assert.equal(receiptAction(m({ toList: ["liste@x.fr"] }), [], "always", "moi@y.fr", "inbox"), "ask", "pas adressé au compte");
  assert.equal(receiptAction(m({ toList: [], ccList: ["moi@y.fr"] }), [], "always", "moi@y.fr", "inbox"), "auto", "en copie");
  for (const role of ["sent", "drafts", "junk", "trash"]) assert.equal(receiptAction(m(), [], "ask", "moi@y.fr", role), "none", role);
});
