// Étiquettes (lot ET).
import { test } from "node:test";
import assert from "node:assert/strict";

const { DEFAULT_LABELS, keywordFor, labelSearch, labelViews, labelsOf, utf7Decode, utf7Encode } = await import("../../src/labels.ts");
const { t } = await import("../../src/i18n.ts");

test("ET : UTF-7 modifié aller et retour, comme Thunderbird", () => {
  assert.equal(utf7Encode("été"), "&AOk-t&AOk-");
  assert.equal(utf7Encode("a&b"), "a&-b");
  assert.equal(utf7Encode("日本"), "&ZeVnLA-");
  for (const s of ["été", "a&b", "日本", "Ça marche ?", ""]) assert.equal(utf7Decode(utf7Encode(s)), s);
  assert.equal(utf7Decode("&%%-x"), "&%%-x", "passage illisible gardé");
});

test("ET : mot-clé d'une nouvelle étiquette, unique et sans caractère interdit", () => {
  assert.equal(keywordFor("Devis", []), "devis");
  assert.equal(keywordFor("À relire", []), "&AOA-_relire", "nom en minuscules, puis UTF-7 modifié");
  assert.equal(keywordFor("Été", ["&AOk-t&AOk-"]), "&AOk-t&AOk-a", "pris, casse ignorée");
  assert.equal(keywordFor("Projet (2026) *", []), "projet__2026___");
  assert.equal(keywordFor("Devis", ["devis"]), "devisa");
  assert.equal(keywordFor("Devis", ["devis", "devisa"]), "devisb");
  assert.match(keywordFor("x".repeat(200), []), /^x{62}$/);
  assert.equal(keywordFor("   ", []), "_");
});

test("ET : étiquettes d'un message, dans l'ordre, inconnues en gris, marques cachées", () => {
  const views = labelViews(DEFAULT_LABELS);
  assert.deepEqual(views.map((v) => v.name), [t("Important"), t("Travail"), t("Personnel"), t("À faire"), t("Plus tard")]);
  const shown = labelsOf(["$Label4", "$Forwarded", "$MDNSent", "$label1", "&AOk-t&AOk-", "$MailFlagBit2", "$librix-later"], views);
  assert.deepEqual(shown.map((v) => v.key), ["$label1", "$label4", "&AOk-t&AOk-"]);
  assert.equal(shown[2].name, "été");
  assert.equal(shown[2].unknown, true);
  assert.deepEqual(labelsOf(undefined, views), []);
  // Nom changé par l'utilisateur.
  const renamed = labelViews([{ key: "$label2", name: "Boulot", color: "#000000" }]);
  assert.equal(renamed[0].name, "Boulot");
  assert.equal(renamed[0].builtin, true);
});

test("ET : recherche par nom d'étiquette, remplacé par son mot-clé", () => {
  const views = labelViews([...DEFAULT_LABELS, { key: "devis_client", name: "Devis client", color: "#000000" }]);
  assert.equal(labelSearch(`étiquette:${t("Travail")} budget`, views), "étiquette:$label2 budget");
  assert.equal(labelSearch('tag:"Devis client"', views), "tag:devis_client");
  assert.equal(labelSearch("label:« devis client » de:marie", views), "label:devis_client de:marie");
  assert.equal(labelSearch("étiquette:$label3", views), "étiquette:$label3");
  assert.equal(labelSearch("étiquette:inconnue", views), "étiquette:inconnue");
  assert.equal(labelSearch("objet:étiquette:x", views), "objet:étiquette:x", "seulement en début de mot");
});

test("mot-clé coupé hors d'un passage UTF-7, suffixe sous la limite (audit 0.5.0)", () => {
  const key = keywordFor("a".repeat(58) + "éééé", []);
  assert.equal(key, "a".repeat(58), "passage « &AOkA6QDpAOk- » entamé : retiré");
  assert.equal(utf7Decode(keywordFor("a".repeat(50) + "é", [])), "a".repeat(50) + "é");
  const long = "x".repeat(200);
  const taken = [keywordFor(long, [])];
  for (let n = 0; n < 60; n++) taken.push(keywordFor(long, taken));
  for (const k of taken) assert.ok(k.length <= 64, `${k.length} caractères`);
  assert.equal(new Set(taken).size, taken.length, "tous différents");
});
