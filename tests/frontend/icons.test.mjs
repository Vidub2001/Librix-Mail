// Icônes (lot IFI) : chaque rôle a un dessin du jeu.
import { test } from "node:test";
import assert from "node:assert/strict";

const { ICONS, Icon } = await import("../../src/icons.ts");

test("IFI : chaque rôle a une icône", () => {
  const names = Object.keys(ICONS);
  assert.ok(names.length >= 50, "table des rôles chargée");
  for (const name of names) assert.ok(ICONS[name], `rôle « ${name} » sans icône`);
});

test("IFI : icône décorative par défaut, nommée sur demande, de la taille demandée", () => {
  const small = Icon({ name: "reply", size: 16 });
  assert.equal(small.props.size, 16);
  assert.equal(small.props["aria-hidden"], true);
  assert.equal(small.props.fill, "none");
  assert.equal(Icon({ name: "flag", filled: true }).props.fill, "currentColor");
  assert.equal(Icon({ name: "mail" }).props.size, 20, "20 px par défaut");
  const named = Icon({ name: "recurrence", label: "Tâche répétée" });
  assert.equal(named.props.role, "img");
  assert.equal(named.props["aria-label"], "Tâche répétée");
  assert.equal(named.props["aria-hidden"], undefined, "une icône nommée n'est pas cachée");
});
