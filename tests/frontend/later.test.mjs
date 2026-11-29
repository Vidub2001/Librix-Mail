// « Me le rappeler plus tard » (lot PT).
import { test } from "node:test";
import assert from "node:assert/strict";

const { t } = await import("../../src/i18n.ts");
const { dueLater, findLaterFolder, laterDue, laterKeyword, returnDue, snooze } = await import("../../src/later.ts");

const folder = (accountId, path, role = "custom", parentId = null) => ({
  id: `${accountId}:${path}`,
  accountId,
  name: path.split("/").pop(),
  path,
  parentId,
  depth: 0,
  role,
  unread: 0,
  total: 0,
  subscribed: true,
});
const message = (id, folderId, keywords = []) => ({
  id,
  folderId,
  accountId: folderId.split(":")[0],
  fromName: "",
  fromEmail: "a@example.com",
  subject: `m${id}`,
  preview: "",
  date: 1,
  flags: { seen: true, flagged: false, answered: false, keywords },
  hasAttachments: false,
});

/** Doublures : chaque appel noté, messages déplacés dans `store`. */
function fakes(folders, store) {
  const calls = [];
  const deps = {
    folders: () => folders,
    list: async (id) => store.filter((m) => m.folderId === id),
    move: async (ids, target) => {
      calls.push(["move", ids, target]);
      for (const m of store) if (ids.includes(m.id)) m.folderId = target;
      return { moved: ids.map((id) => ({ oldId: id, newId: id })), failed: [], sameAccount: ids.length, crossAccount: 0 };
    },
    setLabel: async (ids, key, on) => {
      calls.push(["label", ids, key, on]);
      for (const m of store) if (ids.includes(m.id)) m.flags.keywords = on ? [...m.flags.keywords, key] : m.flags.keywords.filter((k) => k !== key);
    },
    setSeen: async (ids, seen) => calls.push(["seen", ids, seen]),
    createFolder: async (accountId, name) => {
      const f = folder(accountId, name);
      folders.push(f);
      calls.push(["create", accountId, name]);
      return f;
    },
    exempt: (list) => calls.push(["exempt", list.map((m) => m.id)]),
  };
  return { deps, calls };
}

test("PT : heure du retour lue dans le mot-clé, dossier reconnu dans les trois langues", () => {
  assert.equal(laterKeyword(1_800_000_000.7), "$librix-later-1800000000");
  assert.equal(laterDue(["$label1", "$librix-later-1800000000", "$LIBRIX-LATER-1700000000"]), 1_700_000_000, "le plus proche");
  assert.equal(laterDue(["$librix-later-abc", "$label1"]), null);
  assert.equal(laterDue(undefined), null);
  const folders = [folder("a", "INBOX", "inbox"), folder("a", "Projets/Plus tard", "custom", "a:Projets"), folder("b", "Later"), folder("c", "Más tarde")];
  assert.equal(findLaterFolder(folders, "a"), undefined, "pas au premier niveau");
  assert.equal(findLaterFolder(folders, "b")?.id, "b:Later");
  assert.equal(findLaterFolder(folders, "c")?.id, "c:Más tarde");
  const list = [message(1, "b:Later", [laterKeyword(100)]), message(2, "b:Later", [laterKeyword(300)]), message(3, "b:Later")];
  assert.deepEqual(dueLater(list, 200).map((m) => m.id), [1]);
});

test("PT : mis de côté dans un dossier créé au besoin, ancien rappel remplacé", async () => {
  const folders = [folder("a", "INBOX", "inbox")];
  const store = [message(1, "a:INBOX", [laterKeyword(50), "$label1"]), message(2, "a:INBOX")];
  const { deps, calls } = fakes(folders, store);
  assert.equal(await snooze(deps, store, 1000), 2);
  const name = t("Plus tard");
  assert.deepEqual(calls[0], ["create", "a", name]);
  assert.deepEqual(calls[1], ["label", [1, 2], laterKeyword(50), false]);
  assert.deepEqual(calls[2], ["label", [1, 2], laterKeyword(1000), true]);
  assert.deepEqual(calls[3], ["move", [1, 2], `a:${name}`]);
  assert.deepEqual(store[0].flags.keywords, ["$label1", laterKeyword(1000)]);
  // Deuxième fois : dossier existant, rien à déplacer pour un message déjà dedans.
  calls.length = 0;
  await snooze(deps, [store[0]], 2000);
  assert.ok(!calls.some((c) => c[0] === "create" || c[0] === "move"));
});

test("PT : à l'heure dite, retour non lu dans la boîte, mot-clé retiré, règles évitées", async () => {
  const folders = [folder("a", "INBOX", "inbox"), folder("a", "Plus tard")];
  const store = [message(1, "a:Plus tard", [laterKeyword(100)]), message(2, "a:Plus tard", [laterKeyword(900)]), message(3, "a:Plus tard")];
  const { deps, calls } = fakes(folders, store);
  assert.deepEqual(await returnDue(deps, 500), { returned: 1, failed: [] });
  // Audit B10 : déplacement d'abord, mot-clé retiré ensuite sur le nouvel identifiant.
  assert.deepEqual(calls, [
    ["exempt", [1]],
    ["seen", [1], false],
    ["move", [1], "a:INBOX"],
    ["label", [1], laterKeyword(100), false],
  ]);
  assert.equal(store[0].folderId, "a:INBOX");
  assert.deepEqual(store[0].flags.keywords, []);
  assert.equal(store[1].folderId, "a:Plus tard", "pas encore l'heure");
  // Rien à faire : aucun appel.
  calls.length = 0;
  assert.deepEqual(await returnDue(deps, 500), { returned: 0, failed: [] });
  assert.deepEqual(calls, []);
});

test("PT : une erreur d'un compte n'arrête pas les autres", async () => {
  const folders = [folder("a", "INBOX", "inbox"), folder("a", "Plus tard"), folder("b", "INBOX", "inbox"), folder("b", "Later")];
  const store = [message(1, "a:Plus tard", [laterKeyword(1)]), message(2, "b:Later", [laterKeyword(1)])];
  const { deps } = fakes(folders, store);
  const list = deps.list;
  deps.list = async (id) => (id === "a:Plus tard" ? Promise.reject("serveur injoignable") : list(id));
  const r = await returnDue(deps, 10);
  assert.equal(r.returned, 1);
  assert.deepEqual(r.failed, ["serveur injoignable"]);
  assert.equal(store[1].folderId, "b:INBOX");
});

test("B10 : déplacement refusé, le mot-clé de retour reste pour le passage suivant", async () => {
  const folders = [folder("a", "INBOX", "inbox"), folder("a", "Plus tard")];
  const store = [message(1, "a:Plus tard", [laterKeyword(100)])];
  const { deps, calls } = fakes(folders, store);
  deps.move = async (ids, target) => {
    calls.push(["move", ids, target]);
    return { moved: [], failed: ids.map((id) => ({ id, reason: "quota dépassé" })), sameAccount: 0, crossAccount: 0 };
  };
  assert.deepEqual(await returnDue(deps, 500), { returned: 0, failed: ["quota dépassé"] });
  assert.ok(!calls.some((c) => c[0] === "label"), "mot-clé gardé");
  assert.deepEqual(store[0].flags.keywords, [laterKeyword(100)]);
});
