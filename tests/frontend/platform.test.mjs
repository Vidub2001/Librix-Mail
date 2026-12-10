// Système cible (lot IF1) : détection et ordre des boutons d'un dialogue.
import { test } from "node:test";
import assert from "node:assert/strict";

const { detectPlatform, actionFirst, inPlatformOrder, platform } = await import("../../src/platform.ts");

test("IF1 : système d'après l'agent utilisateur du moteur web", () => {
  assert.equal(detectPlatform("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15"), "linux");
  assert.equal(detectPlatform("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0"), "windows");
  assert.equal(detectPlatform("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)"), "macos");
  assert.equal(detectPlatform(""), "linux", "agent inconnu : Linux");
  assert.equal(platform, "linux", "tests sans navigateur : Linux");
});

test("IF1 : l'action d'abord sous Windows, le bouton sans danger d'abord ailleurs", () => {
  assert.equal(actionFirst("windows"), true);
  assert.equal(actionFirst("linux"), false);
  assert.equal(actionFirst("macos"), false);
  const buttons = ["Supprimer", "Annuler"];
  assert.deepEqual(inPlatformOrder(buttons, "windows"), ["Supprimer", "Annuler"]);
  assert.deepEqual(inPlatformOrder(buttons, "linux"), ["Annuler", "Supprimer"]);
  assert.deepEqual(inPlatformOrder(buttons, "macos"), ["Annuler", "Supprimer"]);
  assert.deepEqual(buttons, ["Supprimer", "Annuler"], "la liste donnée n'est pas modifiée");
  assert.deepEqual(inPlatformOrder(["Prendre sa place", "Déposer seulement", "Annuler"], "linux"), ["Annuler", "Déposer seulement", "Prendre sa place"]);
});
