// « Me le rappeler plus tard » (lot PT) : le message part dans un dossier
// « Plus tard » du compte, sur le serveur (vu aussi sur le téléphone), avec
// un mot-clé caché qui garde l'heure du retour (`$librix-later-<secondes>`).
// Le mot-clé suit le message : rien d'autre n'est à garder, l'heure survit à
// une restauration ou à un autre ordinateur. À l'heure dite, si Librix Mail
// tourne, le message revient dans la boîte de réception, non lu, et il est
// annoncé comme un nouveau message, sans repasser par les règles.
import { t } from "./i18n";
import type { Folder, MessageSummary, MoveReport } from "./types";

/** Début du mot-clé qui garde l'heure du retour (caché, voir `labels.ts`). */
export const LATER_PREFIX = "$librix-later-";

/** Noms reconnus du dossier, dans les trois langues de l'interface. */
const LATER_NAMES = ["plus tard", "later", "más tarde"];

/** Mot-clé d'un retour à `at` (secondes Unix). */
export const laterKeyword = (at: number) => `${LATER_PREFIX}${Math.floor(at)}`;

/** Mots-clés de retour d'un message (un seul en principe). */
export function laterKeywords(keywords: readonly string[] | undefined): string[] {
  return (keywords ?? []).filter((k) => k.toLowerCase().startsWith(LATER_PREFIX));
}

/** Heure du retour (secondes Unix), la plus proche s'il y en a plusieurs ; null sans mot-clé lisible. */
export function laterDue(keywords: readonly string[] | undefined): number | null {
  const times = laterKeywords(keywords)
    .map((k) => Number(k.slice(LATER_PREFIX.length)))
    .filter((n) => Number.isSafeInteger(n) && n > 0);
  return times.length > 0 ? Math.min(...times) : null;
}

/** Dossier « Plus tard » d'un compte : au premier niveau, nom reconnu dans l'une des trois langues. */
export function findLaterFolder(folders: readonly Folder[], accountId: string): Folder | undefined {
  return folders.find(
    (f) => f.accountId === accountId && f.parentId === null && f.role === "custom" && LATER_NAMES.includes(f.name.trim().toLowerCase()),
  );
}

/** Messages dont l'heure de retour est passée. */
export function dueLater(list: readonly MessageSummary[], now: number): MessageSummary[] {
  return list.filter((m) => {
    const due = laterDue(m.flags.keywords);
    return due !== null && due <= now;
  });
}

/** Ce dont le retour et la mise de côté ont besoin (l'API, ou des doublures dans les tests). */
export interface LaterDeps {
  folders: () => readonly Folder[];
  /** Liste d'un dossier (le cache, ou une synchronisation). */
  list: (folderId: string) => Promise<MessageSummary[]>;
  move: (ids: number[], folderId: string) => Promise<MoveReport>;
  setLabel: (ids: number[], keyword: string, on: boolean) => Promise<void>;
  setSeen: (ids: number[], seen: boolean) => Promise<void>;
  /** Crée le dossier « Plus tard » du compte et le rend. */
  createFolder: (accountId: string, name: string) => Promise<Folder | undefined>;
  /** Messages remis dans la boîte : les règles ne les reclassent pas (voir `rules.ts`). */
  exempt: (messages: MessageSummary[]) => void;
}

/**
 * Remet dans leur boîte de réception les messages dont l'heure est venue :
 * non lus, sans leur mot-clé, notés pour que les règles ne les reclassent
 * pas. Rend le nombre de messages remis et les erreurs.
 */
export async function returnDue(deps: LaterDeps, now: number): Promise<{ returned: number; failed: string[] }> {
  const folders = deps.folders();
  const result = { returned: 0, failed: [] as string[] };
  const accounts = [...new Set(folders.map((f) => f.accountId))];
  for (const accountId of accounts) {
    const later = findLaterFolder(folders, accountId);
    const inbox = folders.find((f) => f.accountId === accountId && f.role === "inbox");
    if (!later || !inbox) continue;
    try {
      const due = dueLater(await deps.list(later.id), now);
      if (due.length === 0) continue;
      const ids = due.map((m) => m.id);
      deps.exempt(due);
      // Avant le déplacement : le drapeau « lu » suit le message.
      await deps.setSeen(ids, false);
      const report = await deps.move(ids, inbox.id);
      result.returned += report.moved.length + (report.queued ?? 0);
      result.failed.push(...report.failed.map((f) => f.reason));
      // Mot-clé de retour retiré une fois le message revenu, sur son nouvel
      // identifiant (audit B10) : un déplacement refusé le laisse en place, et le
      // message sera repris au passage suivant.
      const back = report.moved.map((m) => m.newId);
      const keys = new Set(due.filter((m) => report.moved.some((r) => r.oldId === m.id)).flatMap((m) => laterKeywords(m.flags.keywords)));
      if (back.length > 0) for (const key of keys) await deps.setLabel(back, key, false);
    } catch (e) {
      result.failed.push(String(e));
    }
  }
  return result;
}

/**
 * Met des messages de côté jusqu'à `at` (secondes Unix) : mot-clé de retour
 * posé (l'ancien retiré), puis déplacement dans le dossier « Plus tard » de
 * leur compte, créé au besoin. Rend le nombre de messages mis de côté.
 */
export async function snooze(deps: LaterDeps, messages: readonly MessageSummary[], at: number): Promise<number> {
  let done = 0;
  const byAccount = new Map<string, MessageSummary[]>();
  for (const m of messages) byAccount.set(m.accountId, [...(byAccount.get(m.accountId) ?? []), m]);
  for (const [accountId, list] of byAccount) {
    const folder = findLaterFolder(deps.folders(), accountId) ?? (await deps.createFolder(accountId, t("Plus tard")));
    if (!folder) throw t("Dossier « Plus tard » impossible à créer.");
    const ids = list.map((m) => m.id);
    for (const key of new Set(list.flatMap((m) => laterKeywords(m.flags.keywords)))) await deps.setLabel(ids, key, false);
    await deps.setLabel(ids, laterKeyword(at), true);
    const away = list.filter((m) => m.folderId !== folder.id).map((m) => m.id);
    if (away.length > 0) {
      const report = await deps.move(away, folder.id);
      if (report.failed.length > 0) throw report.failed.map((f) => f.reason).join("\n");
    }
    done += list.length;
  }
  return done;
}
