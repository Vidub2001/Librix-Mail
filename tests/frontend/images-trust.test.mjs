// Images toujours affichées pour un expéditeur de confiance (lot IM).
import { test } from "node:test";
import assert from "node:assert/strict";

const { imagesTrust, withTrusted, withoutTrusted } = await import("../../src/images-trust.ts");

const m = (extra = {}) => ({ fromEmail: "Club@Rando.example", senderVerified: true, senderCheck: "", encryption: "", flags: { keywords: [] }, ...extra });

test("IM : confiance seulement pour un expéditeur authentifié", () => {
  assert.equal(imagesTrust(m(), ["club@rando.example"], "inbox"), "auto", "casse ignorée");
  assert.equal(imagesTrust(m(), [], "inbox"), "offer");
  assert.equal(imagesTrust(m({ senderVerified: false }), ["club@rando.example"], "inbox"), "unverified", "adresse « De » falsifiable");
  assert.equal(imagesTrust(m({ senderVerified: false }), [], "inbox"), "none", "rien à proposer sans authentification");
  assert.equal(imagesTrust(m({ senderVerified: undefined }), ["club@rando.example"], "inbox"), "unverified", "corps gardé avant la 0.8.1");
});

test("IM : jamais pour un indésirable, un message chiffré ou un expéditeur signalé", () => {
  const trusted = ["club@rando.example"];
  assert.equal(imagesTrust(m(), trusted, "junk"), "none");
  assert.equal(imagesTrust(m({ flags: { keywords: ["$Junk"] } }), trusted, "inbox"), "none");
  assert.equal(imagesTrust(m({ flags: { keywords: ["$LibrixJunk"] } }), trusted, "inbox"), "none");
  assert.equal(imagesTrust(m({ encryption: "ok" }), trusted, "inbox"), "none");
  assert.equal(imagesTrust(m({ senderCheck: "dmarc" }), trusted, "inbox"), "none");
});

test("IM : liste sans doublon, en minuscules, et retrait", () => {
  const one = withTrusted([], " Club@Rando.example ");
  assert.deepEqual(one, ["club@rando.example"]);
  assert.deepEqual(withTrusted(one, "CLUB@rando.example"), one);
  assert.deepEqual(withTrusted(one, "a@b.fr"), ["a@b.fr", "club@rando.example"]);
  assert.deepEqual(withoutTrusted(one, "Club@Rando.example"), []);
});
