// Émoticônes tapées en texte (lot EM2) : seules, jamais au milieu d'un mot ni d'une adresse.
import { test } from "node:test";
import assert from "node:assert/strict";

const { isTrigger, plainSpaces, textEmojiAt, TEXT_EMOJIS } = await import("../../src/emoji-text.ts");

test("EM2 : émoticône seule en fin de texte, la plus longue d'abord", () => {
  assert.deepEqual(textEmojiAt("Merci :)"), { token: ":)", emoji: "🙂" });
  assert.deepEqual(textEmojiAt(":-)"), { token: ":-)", emoji: "🙂" });
  assert.deepEqual(textEmojiAt("à bientôt ;)"), { token: ";)", emoji: "😉" }, "espace insécable avant");
  assert.deepEqual(textEmojiAt("je t'aime <3"), { token: "<3", emoji: "❤️" });
  assert.deepEqual(textEmojiAt("fini </3"), { token: "</3", emoji: "💔" });
  assert.deepEqual(textEmojiAt("oh :'("), { token: ":'(", emoji: "😢" });
  assert.deepEqual(textEmojiAt("trop drôle lol"), { token: "lol", emoji: "😂" });
  assert.deepEqual(textEmojiAt("LOL"), { token: "LOL", emoji: "😂" });
  assert.deepEqual(textEmojiAt("quoi ? :00"), { token: ":00", emoji: "😱" });
});

test("EM2 : rien au milieu d'un mot, d'une adresse ou d'une heure", () => {
  for (const text of ["12:00", "à 9:00", "trolol", "Lola", "http:/", "a:)", "voir:D", "12:30", "C:", "x<3", "", "Merci", "Note :"]) {
    assert.equal(textEmojiAt(text), null, text);
  }
});

test("EM2 : liste courte et sans doublon", () => {
  const tokens = TEXT_EMOJIS.map(([token]) => token);
  assert.equal(new Set(tokens).size, tokens.length);
  assert.ok(tokens.length <= 25);
});

test("EM2 : déclenchée par l'espace et la ponctuation de fin, pas par les autres caractères", () => {
  for (const c of [" ", ".", ",", "!", "?", "\u00a0"]) assert.ok(isTrigger(c), JSON.stringify(c));
  for (const c of ["a", ":", ";", ")", "", "ab"]) assert.ok(!isTrigger(c), JSON.stringify(c));
  assert.equal(plainSpaces("a\u00a0b\u00a0"), "a b ");
});
