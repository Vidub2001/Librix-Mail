// Sélecteur d'émoticônes (lot EM1) : données, recherche, couleur de peau, récentes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { buildEmojiData, fold, rememberEmoji, recentEmojis, saveTone, savedTone, searchEmojis, withTone } = await import("../../src/emoji.ts");

const json = (path) => JSON.parse(readFileSync(new URL(`../../node_modules/emojibase-data/${path}`, import.meta.url), "utf8"));
const french = buildEmojiData(json("fr/compact.json"), json("fr/messages.json"), json("en/compact.json"));

test("EM1 : groupes d'Unicode sans les composants, noms en majuscule", () => {
  assert.equal(french.groups.length, 9);
  assert.ok(!french.groups.some((g) => g.id === 2), "composants écartés");
  assert.equal(french.groups[0].label, "Smileys et émotions");
  assert.ok(!french.emojis.some((e) => e.group === 2 || e.unicode === "🇦"), "ni composants ni lettres régionales seules");
  assert.deepEqual(french.skinTones, ["Peau claire", "Peau moyennement claire", "Peau légèrement mate", "Peau mate", "Peau foncée"]);
  // Ordre d'Unicode : les visages d'abord.
  assert.equal(french.emojis[0].group, 0);
});

test("EM1 : recherche par nom français ou anglais, accents ignorés, tous les mots", () => {
  const labels = (q) => searchEmojis(french.emojis, q).map((e) => e.label);
  assert.ok(labels("pouce vers le haut").includes("pouce vers le haut"));
  assert.ok(labels("thumbs up").includes("pouce vers le haut"), "nom anglais");
  assert.ok(labels("COEUR").some((l) => l.includes("cœur")), "casse et ligature par les mots-clés");
  assert.ok(labels("éléphant").length > 0 && labels("elephant").length > 0, "accents ignorés");
  assert.deepEqual(labels("zzqx"), []);
  assert.deepEqual(labels("   "), [], "rien à chercher");
  assert.equal(searchEmojis(french.emojis, "a", 10).length, 10, "nombre de résultats borné");
  assert.equal(fold("Élan À"), "elan a");
});

test("EM1 : couleur de peau appliquée seulement aux émoticônes qui l'acceptent", () => {
  const wave = french.emojis.find((e) => e.unicode === "👋");
  assert.equal(withTone(wave, 0), "👋");
  assert.equal(withTone(wave, 1), "👋🏻");
  assert.equal(withTone(wave, 5), "👋🏿");
  const handshake = french.emojis.find((e) => e.unicode === "🤝");
  assert.equal(withTone(handshake, 2), "🤝🏼", "variante à deux mains de même couleur");
  const cat = french.emojis.find((e) => e.unicode === "🐱");
  assert.equal(withTone(cat, 3), "🐱", "pas de variante : inchangée");
});

test("EM1 : récentes, la dernière en tête, sans doublon, bornées ; couleur de peau gardée", () => {
  localStorage.removeItem("librix.emoji.recent");
  assert.deepEqual(recentEmojis(), []);
  rememberEmoji("🙂");
  rememberEmoji("👍");
  rememberEmoji("🙂");
  assert.deepEqual(recentEmojis(), ["🙂", "👍"]);
  for (let i = 0; i < 40; i++) rememberEmoji(String(i));
  assert.equal(recentEmojis().length, 27);
  localStorage.setItem("librix.emoji.recent", "pas du JSON");
  assert.deepEqual(recentEmojis(), [], "stockage abîmé : rien");
  localStorage.setItem("librix.emoji.recent", JSON.stringify(["😀", 3, null]));
  assert.deepEqual(recentEmojis(), ["😀"], "seulement des textes");

  localStorage.removeItem("librix.emoji.tone");
  assert.equal(savedTone(), 0);
  saveTone(4);
  assert.equal(savedTone(), 4);
  localStorage.setItem("librix.emoji.tone", "9");
  assert.equal(savedTone(), 0, "valeur hors limites : sans couleur");
});
