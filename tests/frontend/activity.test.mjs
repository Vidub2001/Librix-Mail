// Travail de fond pendant l'inactivité (lot VS3).
import { test } from "node:test";
import assert from "node:assert/strict";

const { IDLE_DELAY_MS, idleWait, waitForIdle } = await import("../../src/activity.ts");

test("VS3 : attente jusqu'à 10 s sans activité, fenêtre au premier plan", () => {
  assert.equal(IDLE_DELAY_MS, 10_000);
  assert.equal(idleWait(100_000, 100_000, false), 10_000, "vient d'agir : 10 s");
  assert.equal(idleWait(104_000, 100_000, false), 6_000);
  assert.equal(idleWait(110_000, 100_000, false), 0, "10 s sans rien : tout de suite");
  assert.equal(idleWait(500_000, 100_000, false), 0);
});

test("VS3 : fenêtre cachée ou quittée, pas d'attente ; horloge reculée bornée", () => {
  assert.equal(idleWait(100_000, 100_000, true), 0, "fenêtre réduite ou autre application");
  assert.equal(idleWait(100_000, 900_000, false), 10_000, "activité « à venir » ramenée à maintenant");
});

test("VS3 : une activité pendant l'attente la prolonge", async () => {
  let clock = 0;
  let last = 0;
  const waits = [];
  const sleep = async (ms) => {
    waits.push(ms);
    clock += ms;
    // L'utilisateur agit une fois, 4 s avant la fin de la première attente.
    if (waits.length === 1) last = clock - 4_000;
  };
  await waitForIdle(() => last, () => false, sleep, () => clock);
  assert.deepEqual(waits, [10_000, 6_000], "10 s, puis encore 6 s après l'action");
  assert.equal(clock, 16_000);
});

test("VS3 : fenêtre quittée pendant l'attente, reprise aussitôt", async () => {
  let clock = 0;
  let away = false;
  const waits = [];
  const sleep = async (ms) => {
    waits.push(ms);
    clock += 1_000;
    away = true;
  };
  await waitForIdle(() => 0, () => away, sleep, () => clock);
  assert.deepEqual(waits, [10_000]);
});
