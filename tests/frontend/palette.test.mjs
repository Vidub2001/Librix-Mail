// Palette de commandes (lot IFP) : commandes tirées des raccourcis, recherche.
import { test } from "node:test";
import assert from "node:assert/strict";

const { filterCommands, nextCommandIndex, shortcutCommands } = await import("../../src/palette.ts");
const { SHORTCUTS, shortcutFor } = await import("../../src/shortcuts.ts");

const command = (id, label, reason) => ({ id, label, reason, run() {} });
const ids = (list) => list.map((c) => c.id);

test("IFP : Ctrl+K ouvre la palette, K seul reste « message précédent »", () => {
  const key = (k, mods = {}) => ({ key: k, ctrlKey: false, altKey: false, metaKey: false, shiftKey: false, ...mods });
  assert.equal(shortcutFor(key("k", { ctrlKey: true })), "palette");
  assert.equal(shortcutFor(key("K", { metaKey: true })), "palette");
  assert.equal(shortcutFor(key("k")), "previous");
  assert.equal(shortcutFor(key("k", { ctrlKey: true, shiftKey: true })), null);
  assert.ok(SHORTCUTS.some((s) => s.id === "palette"), "rappelé dans la fenêtre d'aide");
});

test("IFP : commandes lues dans la liste des raccourcis, nom et touches compris", () => {
  let ran = "";
  const commands = shortcutCommands(
    { help: () => (ran = "help"), reply: () => (ran = "reply"), archive: () => (ran = "archive") },
    { archive: "pas de sélection" },
  );
  // Ordre de la fenêtre d'aide, et rien d'autre que les actions données.
  assert.deepEqual(ids(commands), ["reply", "archive", "help"]);
  for (const c of commands) {
    const s = SHORTCUTS.find((x) => x.id === c.id);
    assert.equal(c.label, s.label());
    assert.equal(c.keys, s.keys());
  }
  // Indisponible : gardée, avec sa raison.
  assert.equal(commands[1].reason, "pas de sélection");
  assert.equal(commands[0].reason, undefined);
  commands[0].run();
  assert.equal(ran, "reply");
});

test("IFP : recherche sans casse ni accents, tous les mots, début du nom d'abord", () => {
  const commands = [
    command("a", "Marquer comme lu ou non lu"),
    command("b", "Répondre à tous"),
    command("c", "Thème sombre"),
    command("d", "Message précédent"),
    command("e", "Répondre"),
  ];
  assert.deepEqual(ids(filterCommands(commands, "")), ["a", "b", "c", "d", "e"]);
  assert.deepEqual(ids(filterCommands(commands, "  ")), ["a", "b", "c", "d", "e"]);
  assert.deepEqual(ids(filterCommands(commands, "THEME")), ["c"]);
  assert.deepEqual(ids(filterCommands(commands, "precedent")), ["d"]);
  assert.deepEqual(ids(filterCommands(commands, "rép")), ["b", "e"]);
  assert.deepEqual(ids(filterCommands(commands, "tous rep")), ["b"], "mots dans le désordre");
  // « m » : dans plusieurs noms ; ceux qui commencent par la saisie passent devant.
  assert.deepEqual(ids(filterCommands(commands, "me")), ["d", "a", "c"]);
  assert.deepEqual(ids(filterCommands(commands, "zzz")), []);
});

test("IFP : une commande indisponible reste dans les résultats", () => {
  const commands = [command("a", "Archiver", "Aucun message sélectionné"), command("b", "Agenda")];
  const found = filterCommands(commands, "a");
  assert.deepEqual(ids(found), ["a", "b"]);
  assert.equal(found[0].reason, "Aucun message sélectionné");
});

test("IFP : flèches dans la liste, en boucle", () => {
  assert.equal(nextCommandIndex(3, 0, false), 1);
  assert.equal(nextCommandIndex(3, 2, false), 0);
  assert.equal(nextCommandIndex(3, 0, true), 2);
  assert.equal(nextCommandIndex(3, -1, false), 0);
  assert.equal(nextCommandIndex(3, -1, true), 2);
  assert.equal(nextCommandIndex(0, 0, false), -1);
});
