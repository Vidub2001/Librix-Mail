// Liens d'un message au clavier (lot IF2d).
import { test } from "node:test";
import assert from "node:assert/strict";

const { linkAddress, nextLinkIndex } = await import("../../src/link-nav.ts");
const { shortcutFor } = await import("../../src/shortcuts.ts");

const key = (k, mods = {}) => ({ key: k, ctrlKey: false, altKey: false, metaKey: false, shiftKey: false, ...mods });

test("IF2d : L et Maj+L, jamais avec Ctrl, Alt ou Cmd", () => {
  assert.equal(shortcutFor(key("l")), "link");
  assert.equal(shortcutFor(key("L", { shiftKey: true })), "linkBack");
  assert.equal(shortcutFor(key("L")), "link", "verrouillage des majuscules : comme sans Maj");
  assert.equal(shortcutFor(key("l", { ctrlKey: true })), null, "Ctrl+L reste au système");
  assert.equal(shortcutFor(key("l", { altKey: true })), null);
});

test("IF2d : lien suivant et précédent, en boucle ; premier ou dernier sans lien en cours", () => {
  assert.equal(nextLinkIndex(3, -1, false), 0, "aucun lien en cours : le premier");
  assert.equal(nextLinkIndex(3, -1, true), 2, "en reculant : le dernier");
  assert.equal(nextLinkIndex(3, 0, false), 1);
  assert.equal(nextLinkIndex(3, 2, false), 0, "après le dernier : le premier");
  assert.equal(nextLinkIndex(3, 0, true), 2, "avant le premier : le dernier");
  assert.equal(nextLinkIndex(1, 0, false), 0);
  assert.equal(nextLinkIndex(0, -1, false), -1, "message sans lien");
});

test("IF2d : adresse affichée, celle de l'infobulle du lien réécrit", () => {
  const link = (attrs) => ({ getAttribute: (name) => attrs[name] ?? null });
  assert.equal(
    linkAddress(link({ href: "https://link.librix.invalid/suspect?url=x", title: "https://banque-exemple.example.net/connexion" })),
    "https://banque-exemple.example.net/connexion",
    "lien trompeur : l'adresse réelle, pas l'adresse interne",
  );
  assert.equal(linkAddress(link({ href: "https://exemple.fr/" })), "https://exemple.fr/");
});
