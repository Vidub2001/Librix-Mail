// Nouvelle version publiée (lot K1) : rythme des vérifications et version écartée.
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { checkDue, checkOnce, skipVersion, watchUpdates, worthShowing } from "../../src/updates.ts";

const HOUR = 3600_000;

test("K1 : GitHub interrogé au plus une fois par jour", () => {
  const now = Date.UTC(2026, 10, 18, 15);
  assert.equal(checkDue(now, null), true, "jamais vérifié");
  assert.equal(checkDue(now, now - 23 * HOUR), false);
  assert.equal(checkDue(now, now - 24 * HOUR), true);
  assert.equal(checkDue(now, now + 2 * HOUR), true, "horloge reculée : on vérifie quand même");
});

test("K1 : version écartée jamais resignalée, la suivante si", () => {
  const found = { version: "0.3.5", url: "https://github.com/Vidub2001/Librix-Mail/releases/tag/v0.3.5" };
  assert.equal(worthShowing(found, null), true);
  assert.equal(worthShowing(found, "0.3.5"), false);
  assert.equal(worthShowing({ ...found, version: "0.3.6" }, "0.3.5"), true);
  assert.equal(worthShowing(null, null), false);
});

test("K1 : un passage interroge GitHub une fois par jour, et note seulement les réponses", async () => {
  localStorage.removeItem("librix.update.lastCheck");
  localStorage.removeItem("librix.update.skipped");
  const now = Date.UTC(2026, 10, 19, 10);
  const release = { version: "0.3.6", url: "https://github.com/Vidub2001/Librix-Mail/releases/tag/v0.3.6" };
  let calls = 0;
  const github = (answer) => () => {
    calls += 1;
    return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
  };
  await assert.rejects(checkOnce(now, github(new Error("hors ligne"))), /hors ligne/);
  assert.deepEqual(await checkOnce(now + HOUR, github(release)), release, "échec non noté : nouvel essai à l'heure suivante");
  assert.equal(await checkOnce(now + 2 * HOUR, github(release)), null, "déjà vérifié aujourd'hui");
  assert.equal(calls, 2, "GitHub interrogé deux fois seulement");
  skipVersion("0.3.6");
  assert.equal(await checkOnce(now + 26 * HOUR, github(release)), null, "version écartée");
  assert.equal(await checkOnce(now + 51 * HOUR, github(null)), null, "rien de plus récent");
  assert.equal(calls, 4);
});

/** Laisse s'exécuter les promesses en attente (réponse de GitHub, puis onFound). */
const settle = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

test("K1 : premier essai une minute après le démarrage, puis toutes les heures, rien après l'arrêt", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"], now: Date.UTC(2026, 10, 28, 9) });
  localStorage.removeItem("librix.update.lastCheck");
  localStorage.removeItem("librix.update.skipped");
  const release = { version: "0.4.3", url: "https://github.com/Vidub2001/Librix-Mail/releases/tag/v0.4.3" };
  const found = [];
  let calls = 0;
  const stop = watchUpdates(
    (v) => found.push(v),
    () => {
      calls += 1;
      return calls === 1 ? Promise.reject(new Error("hors ligne")) : Promise.resolve(release);
    },
  );
  t.mock.timers.tick(59_000);
  await settle();
  assert.equal(calls, 0, "rien avant une minute");
  t.mock.timers.tick(1_000);
  await settle();
  assert.equal(calls, 1, "premier essai, hors ligne : rien de signalé");
  assert.deepEqual(found, []);
  t.mock.timers.tick(3600_000);
  await settle();
  assert.equal(calls, 2, "nouvel essai à l'heure suivante");
  assert.deepEqual(found, [release]);
  stop();
  t.mock.timers.tick(30 * 3600_000);
  await settle();
  assert.equal(calls, 2, "arrêté : plus d'essai");
});

test("K1 : réponse arrivée après l'arrêt ignorée", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"], now: Date.UTC(2026, 10, 29, 9) });
  localStorage.removeItem("librix.update.lastCheck");
  localStorage.removeItem("librix.update.skipped");
  let answer;
  const found = [];
  const stop = watchUpdates(
    (v) => found.push(v),
    () => new Promise((resolve) => (answer = resolve)),
  );
  t.mock.timers.tick(60_000);
  stop();
  answer({ version: "0.4.3", url: "" });
  await settle();
  assert.deepEqual(found, [], "fenêtre fermée entre-temps");
});

test("K1 : stockage indisponible, GitHub interrogé quand même et rien ne casse", async () => {
  const saved = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: () => {
      throw new Error("stockage refusé");
    },
    setItem: () => {
      throw new Error("stockage refusé");
    },
  };
  try {
    const release = { version: "0.4.3", url: "" };
    assert.deepEqual(await checkOnce(Date.UTC(2026, 10, 28), () => Promise.resolve(release)), release);
    skipVersion("0.4.3");
  } finally {
    globalThis.localStorage = saved;
  }
});
