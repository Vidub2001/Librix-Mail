// Tests de src/follow-up.ts (lot RL) : `npm test`, lancé par `make audit`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { followUpChoices, followUpOf, isDue, newlyDue, splitFollowUps } from "../../src/follow-up.ts";

const f = (messageId, due, sentId = null) => ({ accountId: "a1", messageId, due, sentAt: 1_000, subject: "Devis", to: ["marie@example.com"], sentId });

test("RL : dans 3 jours et dans une semaine, à 9 h", () => {
  const now = new Date(2026, 11, 1, 22, 30); // mardi 1er décembre, 22 h 30
  const [three, week] = followUpChoices(now);
  assert.equal(new Date(three.at * 1000).toString(), new Date(2026, 11, 4, 9, 0).toString());
  assert.equal(new Date(week.at * 1000).toString(), new Date(2026, 11, 8, 9, 0).toString());
  // Passage à l'heure d'hiver : toujours 9 h, heure locale.
  const [, octobre] = followUpChoices(new Date(2026, 9, 20, 10, 0));
  assert.equal(new Date(octobre.at * 1000).getHours(), 9);
});

test("RL : échéances annoncées une seule fois, la plus ancienne en tête", () => {
  const list = [f("b@x", 500), f("a@x", 100), f("c@x", 900)];
  assert.ok(isDue(list[0], 500), "à l'heure dite");
  assert.ok(!isDue(list[2], 500));
  const announced = new Set();
  assert.deepEqual(newlyDue(list, 600, announced).map((x) => x.messageId), ["b@x", "a@x"]);
  assert.deepEqual(newlyDue(list, 600, announced), [], "pas deux fois");
  assert.deepEqual(newlyDue(list, 1_000, announced).map((x) => x.messageId), ["c@x"]);
  const { due, waiting } = splitFollowUps(list, 600);
  assert.deepEqual(due.map((x) => x.messageId), ["a@x", "b@x"]);
  assert.deepEqual(waiting.map((x) => x.messageId), ["c@x"]);
});

test("RL : relance d'un message envoyé retrouvée par sa copie", () => {
  const list = [f("a@x", 100, 42), f("b@x", 200)];
  assert.equal(followUpOf(list, 42)?.messageId, "a@x");
  assert.equal(followUpOf(list, 7), undefined);
});
