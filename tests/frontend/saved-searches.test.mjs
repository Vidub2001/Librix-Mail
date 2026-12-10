// Tests de src/saved-searches.ts (lot DR) : `npm test`, lancé par `make audit`.
// Les refus sont vérifiés sans leur texte, qui suit la langue du système.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MAX_SAVED_SEARCHES,
  SEARCHES_KEY,
  addSearch,
  inScope,
  loadSearches,
  parseSearches,
  removeSearch,
  renameSearch,
  saveSearches,
  searchEntryId,
  searchOfEntry,
} from "../../src/saved-searches.ts";

globalThis.window ??= { dispatchEvent: () => true, addEventListener() {}, removeEventListener() {} };

test("DR : ajout, nom unique sans casse, renommer, supprimer", () => {
  let list = addSearch([], { name: "Factures", query: "de:compta avec:pj", accountId: null }, "a");
  list = addSearch(list, { name: "  Client A ", query: " de:client-a.example.com ", accountId: "pro" }, "b");
  assert.deepEqual(list[1], { id: "b", name: "Client A", query: "de:client-a.example.com", accountId: "pro" });
  assert.throws(() => addSearch(list, { name: "factures", query: "x", accountId: null }));
  assert.throws(() => addSearch(list, { name: " ", query: "x", accountId: null }));
  assert.throws(() => addSearch(list, { name: "Vide", query: "  ", accountId: null }));
  assert.throws(() => renameSearch(list, "b", "FACTURES"));
  assert.equal(renameSearch(list, "b", "Client A (pro)")[1].name, "Client A (pro)");
  assert.equal(renameSearch(list, "a", "Factures")[0].name, "Factures", "son propre nom reste permis");
  assert.deepEqual(removeSearch(list, "a").map((s) => s.id), ["b"]);
});

test("DR : 30 recherches au plus", () => {
  let list = [];
  for (let i = 0; i < MAX_SAVED_SEARCHES; i++) list = addSearch(list, { name: `R${i}`, query: `objet:${i}`, accountId: null }, `id${i}`);
  assert.throws(() => addSearch(list, { name: "Une de trop", query: "x", accountId: null }));
});

test("DR : liste relue avec prudence, enregistrée puis relue", () => {
  const raw = JSON.stringify([
    { id: "a", name: "Factures", query: "avec:pj", accountId: null },
    { id: "a", name: "Doublon", query: "x" },
    { id: "b", name: "", query: "x" },
    { id: "c", name: "Sans recherche", query: "" },
    { id: "d", name: "Compte", query: "de:x", accountId: 42 },
    "pas un objet",
    null,
  ]);
  assert.deepEqual(parseSearches(raw), [
    { id: "a", name: "Factures", query: "avec:pj", accountId: null },
    { id: "d", name: "Compte", query: "de:x", accountId: null },
  ]);
  assert.deepEqual(parseSearches("{"), []);
  assert.deepEqual(parseSearches(null), []);
  saveSearches([{ id: "z", name: "Z", query: "z", accountId: "perso" }]);
  assert.ok(localStorage.getItem(SEARCHES_KEY), "hors de Tauri : stockage local");
  assert.deepEqual(loadSearches(), [{ id: "z", name: "Z", query: "z", accountId: "perso" }]);
});

test("DR : entrée du volet des dossiers et boîtes de la recherche", () => {
  const list = [{ id: "z", name: "Z", query: "z", accountId: "perso" }];
  assert.equal(searchOfEntry(list, searchEntryId(list[0]))?.name, "Z");
  assert.equal(searchOfEntry(list, "perso:INBOX"), undefined);
  assert.equal(searchOfEntry(list, null), undefined);
  const found = [{ id: 1, accountId: "perso" }, { id: 2, accountId: "pro" }];
  assert.deepEqual(inScope(found, "pro").map((m) => m.id), [2]);
  assert.deepEqual(inScope(found, null).map((m) => m.id), [1, 2]);
});

test("IF3 : « Annuler » remet une recherche supprimée à sa place", async () => {
  const { removeSearch, restoreSearch, MAX_SAVED_SEARCHES } = await import("../../src/saved-searches.ts");
  const list = ["a", "b", "c"].map((id) => ({ id, name: `Recherche ${id}`, query: id, accountId: null }));
  const without = removeSearch(list, "b");
  assert.deepEqual(restoreSearch(without, list[1], 1).map((s) => s.id), ["a", "b", "c"], "remise à sa place");
  assert.deepEqual(restoreSearch(list, list[1], 1).map((s) => s.id), ["a", "b", "c"], "déjà là : rien");
  assert.deepEqual(restoreSearch([], list[1], 5).map((s) => s.id), ["b"], "rang borné à la liste");
  const taken = [...without, { id: "z", name: "recherche B", query: "z", accountId: null }];
  assert.deepEqual(restoreSearch(taken, list[1], 1).map((s) => s.id), ["a", "c", "z"], "nom repris entre-temps : rien");
  const full = Array.from({ length: MAX_SAVED_SEARCHES }, (_, i) => ({ id: `f${i}`, name: `Pleine ${i}`, query: "q", accountId: null }));
  assert.equal(restoreSearch(full, list[1], 0).length, MAX_SAVED_SEARCHES, "liste pleine : rien");
});
