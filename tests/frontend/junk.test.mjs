// Courrier indésirable (lots SP1 à SP3) : appels de l'interface, par la maquette
// hors de Tauri (comme le backend : signaler, annuler, état, oubli, tri).
import { test } from "node:test";
import assert from "node:assert/strict";

const { api } = await import("../../src/api.ts");
const { shortcutFor } = await import("../../src/shortcuts.ts");
const { loadSettings } = await import("../../src/settings.ts");

const key = (k, mods = {}) => ({ key: k, ctrlKey: false, altKey: false, metaKey: false, shiftKey: false, ...mods });

test("SP1 : Maj+J signale, J seul reste « message suivant »", () => {
  assert.equal(shortcutFor(key("J", { shiftKey: true })), "junk");
  assert.equal(shortcutFor(key("j")), "next");
});

test("SP1 : signalé, dossier des indésirables créé, annulé, puis rendu à la boîte de réception", async () => {
  const before = (await api.listFolders()).folders;
  const inbox = before.find((f) => f.accountId === "perso" && f.role === "inbox");
  const [message] = await api.listMessages(inbox.id);
  const report = await api.reportJunk([message.id], true);
  assert.equal(report.moved.length, 1);
  const folders = (await api.listFolders()).folders;
  const junk = folders.find((f) => f.accountId === "perso" && f.role === "junk");
  assert.ok(junk, "dossier créé");
  assert.deepEqual(
    report.undo.map((u) => [u.id, u.from, u.to]),
    [[message.id, inbox.id, junk.id]],
    "de quoi annuler, noté avant le déplacement",
  );
  assert.equal((await api.junkStatus()).spam, 1);
  const back = await api.undoJunk(report.undo);
  assert.equal(back.moved.length, 1, "rendu à la boîte de réception");
  assert.equal((await api.junkStatus()).spam, 0, "annulé : oublié");
  const moved = back.moved[0].newId;
  assert.ok((await api.listMessages(inbox.id)).some((m) => m.id === moved));
  assert.equal((await api.undoJunk(report.undo)).failed.length, 1, "déjà annulé : introuvable");
  const kept = await api.reportJunk([moved], false);
  assert.deepEqual(kept.undo.map((u) => u.to), [null], "déjà dans la boîte de réception : pas déplacé");
  await api.undoJunk(kept.undo);
  const toJunk = await api.reportJunk([moved], true);
  const again = await api.reportJunk([toJunk.moved[0].newId], false);
  assert.equal(again.moved.length, 1, "rendu à la boîte de réception");
  assert.deepEqual(await api.junkStatus(), { spam: 0, ham: 1, needed: 20, ready: false });
  assert.equal((await api.junkForget()).ham, 0);
  const sorted = await api.junkSort([moved], "normal", []);
  assert.deepEqual(sorted.classified, []);
});

test("SP3 : tri activé d'office une fois le seuil atteint, sensibilité normale", () => {
  const s = loadSettings();
  assert.equal(s.junkAuto, null);
  assert.equal(s.junkSensitivity, "normal");
  assert.deepEqual(s.junkExcluded, []);
});

test("SP2 : apprendre des dossiers existants, sans reprendre un signalement", async () => {
  await api.junkForget();
  const folders = (await api.listFolders()).folders;
  const inbox = folders.find((f) => f.accountId === "perso" && f.role === "inbox");
  const [first] = await api.listMessages(inbox.id);
  const reported = (await api.reportJunk([first.id], true)).moved[0].newId;
  await api.reportJunk([reported], false);
  const status = await api.junkBootstrap();
  assert.ok(status.ham >= 1, "messages lus de la réception appris comme légitimes");
  const again = await api.junkBootstrap();
  assert.deepEqual(again, status, "relancé : rien de plus");
  await api.junkForget();
});
