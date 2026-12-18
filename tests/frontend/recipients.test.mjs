// Destinataires d'un message (lot DT) : tous les « À » et les « Cc ».
import { test } from "node:test";
import assert from "node:assert/strict";

const { person, personText, recipients } = await import("../../src/recipients.ts");
const { printLines } = await import("../../src/print.ts");
const { t } = await import("../../src/i18n.ts");

test("DT : nom et adresse lus, guillemets et virgule dans le nom", () => {
  assert.deepEqual(person("Marie <marie@x.fr>"), { name: "Marie", email: "marie@x.fr" });
  assert.deepEqual(person('"Dupont, Paul" <paul@y.fr>'), { name: "Dupont, Paul", email: "paul@y.fr" });
  assert.deepEqual(person("luc@z.fr"), { name: "luc@z.fr", email: "luc@z.fr" });
  assert.deepEqual(person("<anne@x.fr>"), { name: "anne@x.fr", email: "anne@x.fr" });
  assert.equal(personText(person("Marie <marie@x.fr>")), "Marie <marie@x.fr>");
  assert.equal(personText(person("luc@z.fr")), "luc@z.fr");
});

test("DT : tous les destinataires et la copie, avec leur nom", () => {
  const r = recipients({
    to: "Marie <marie@x.fr>",
    toList: ["marie@x.fr", "paul@y.fr"],
    ccList: ["luc@z.fr"],
    toNames: ["Marie <marie@x.fr>", "Dupont, Paul <paul@y.fr>"],
    ccNames: ["Luc <luc@z.fr>"],
  });
  assert.deepEqual(r.to.map((p) => p.name), ["Marie", "Dupont, Paul"]);
  assert.deepEqual(r.cc, [{ name: "Luc", email: "luc@z.fr" }]);
});

test("DT : corps gardé avant la 0.8.1, adresses seules sauf le premier nom", () => {
  const r = recipients({ to: "Marie <marie@x.fr>", toList: ["MARIE@x.fr", "paul@y.fr"], ccList: ["luc@z.fr"] });
  assert.deepEqual(r.to, [
    { name: "Marie", email: "marie@x.fr" },
    { name: "paul@y.fr", email: "paul@y.fr" },
  ]);
  assert.deepEqual(r.cc, [{ name: "luc@z.fr", email: "luc@z.fr" }]);
  const seul = recipients({ to: "Marie <marie@x.fr>", toList: [], ccList: [] });
  assert.deepEqual(seul.to, [{ name: "Marie", email: "marie@x.fr" }], "rien d'autre de connu");
});

test("DT : impression, tous les « À » et la copie avec leur nom", () => {
  const lines = printLines({
    fromName: "Marie",
    fromEmail: "marie@x.fr",
    date: 1_795_000_000,
    attachments: [],
    to: "Paul <paul@y.fr>",
    toList: ["paul@y.fr", "luc@z.fr"],
    ccList: ["anne@x.fr"],
    toNames: ["Paul <paul@y.fr>", "luc@z.fr"],
    ccNames: ["Anne <anne@x.fr>"],
  });
  assert.equal(lines.find((l) => l.label === t("À")).value, "Paul <paul@y.fr>, luc@z.fr");
  assert.equal(lines.find((l) => l.label === t("Cc")).value, "Anne <anne@x.fr>");
});
