// Tests de src/contact-groups.ts (lot GR) : `npm test`, lancé par `make audit`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { groupAddresses, looksLikeAddress, memberCandidates, membersOf, uidKey } from "../../src/contact-groups.ts";

const person = (uid, name, emails = []) => ({ id: `local|${uid}`, source: "local", uid, name, emails, phones: [], organization: "", note: "" });
const all = [
  person("marie", "Marie Curie", ["marie@x.fr", "marie@y.fr"]),
  person("urn:uuid:PAUL", "Paul Langevin", ["paul@x.fr"]),
  person("sans", "Sans Adresse"),
];
const group = { ...person("g", "Labo"), group: true, members: ["urn:uuid:marie", "paul", "sans", "disparu", "mailto:MARIE@x.fr", "mailto:ext@z.fr"] };
all.push(group);

test("GR : membres reconnus par leur UID, comme le backend", () => {
  assert.equal(uidKey("urn:uuid:ABC"), "abc");
  const m = membersOf(group, all);
  assert.deepEqual(
    m.map((x) => [x.ref, x.contact?.name ?? null, x.email ?? null, x.problem ?? null]),
    [
      ["urn:uuid:marie", "Marie Curie", "marie@x.fr", null],
      ["paul", "Paul Langevin", "paul@x.fr", null],
      ["sans", "Sans Adresse", null, "no-address"],
      ["disparu", null, null, "missing"],
      ["mailto:MARIE@x.fr", null, "MARIE@x.fr", null],
      ["mailto:ext@z.fr", null, "ext@z.fr", null],
    ],
  );
  assert.deepEqual(groupAddresses(group, all), { emails: ["marie@x.fr", "paul@x.fr", "ext@z.fr"], missing: 2 }, "sans doublon, casse ignorée");
});

test("GR : membres proposés, ni groupes ni déjà membres", () => {
  const small = { ...group, members: ["marie"] };
  assert.deepEqual(memberCandidates(small, all, "a").map((c) => c.name), ["Paul Langevin", "Sans Adresse"]);
  assert.deepEqual(memberCandidates(small, all, "x.fr").map((c) => c.name), ["Paul Langevin"]);
  assert.deepEqual(memberCandidates(small, all, "  "), []);
  assert.ok(looksLikeAddress("pmo@client.example.com"));
  assert.ok(!looksLikeAddress("Paul"));
  assert.ok(!looksLikeAddress("a@b"));
  assert.ok(!looksLikeAddress("a b@c.fr"));
  assert.ok(looksLikeAddress("  marie@x.fr  "), "espaces autour ignorés");
  for (const bad of ["marie@x.fr,paul@y.fr", "<marie@x.fr>", 'ma"rie@x.fr', "a@b@c.fr", "marie@x.fr;"]) assert.ok(!looksLikeAddress(bad), bad);
  // Saisie démesurée : traitée en temps linéaire, sans retour arrière.
  const started = Date.now();
  assert.ok(!looksLikeAddress(`a@${"b.".repeat(200_000)}`));
  assert.ok(Date.now() - started < 500, "moins d'une demi-seconde");
});
