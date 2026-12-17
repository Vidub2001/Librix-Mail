// Comportements de la liste des messages sur une grande boîte (lot VT1a),
// fixés avant la liste par pages (lot VT1) : ils doivent rester vrais quand
// seules les lignes visibles seront dessinées et les messages chargés par pages.
// Maquette : dossier « Volumineux » du compte Gmail perso, créé seulement ici.
import { expect, test, type Page } from "@playwright/test";

/** Messages de la grande boîte : au-delà de plusieurs pages d'affichage (150). */
const TOTAL = 2000;

/** Objet du message n (1 : le plus ancien, `TOTAL` : le plus récent, en tête). */
const subject = (n: number) => `Message volumineux n° ${String(n).padStart(4, "0")}`;

const list = (page: Page) => page.getByRole("listbox", { name: "Messages" });
const row = (page: Page, n: number) => list(page).getByText(subject(n), { exact: true });
const selectedSubjects = (page: Page) => list(page).locator(".msg.selected .msg-subject");

/** Nombre de messages sélectionnés, tel que l'annonce le volet de lecture. */
async function expectSelected(page: Page, n: number) {
  await expect(page.getByText(`${n} éléments sélectionnés`, { exact: true })).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.context().addInitScript((total) => {
    if (localStorage.getItem("librix.mail") === null) localStorage.setItem("librix.mail", JSON.stringify({ undoSendSeconds: 0 }));
    localStorage.setItem("librix.demo.big", String(total));
  }, TOTAL);
  await page.goto("/");
  await page.getByRole("treeitem").filter({ hasText: "Volumineux" }).first().click();
  await expect(row(page, TOTAL)).toBeVisible();
});

test("VT1a : grande boîte, le défilement mène jusqu'au plus ancien message", async ({ page }) => {
  const oldest = row(page, 1);
  for (let i = 0; i < 60 && (await oldest.count()) === 0; i++) {
    await list(page).evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    await page.waitForTimeout(50);
  }
  await oldest.scrollIntoViewIfNeeded();
  await expect(oldest).toBeVisible();
});

test("VT1a : Fin puis Début au clavier, jusqu'aux deux bouts de la boîte", async ({ page }) => {
  await row(page, TOTAL).click();
  for (let i = 0; i < 60; i++) {
    if ((await selectedSubjects(page).allInnerTexts()).includes(subject(1))) break;
    await page.keyboard.press("End");
  }
  await expect(selectedSubjects(page)).toHaveText(subject(1));
  await expect(row(page, 1)).toBeInViewport();
  await page.keyboard.press("Home");
  await expect(selectedSubjects(page)).toHaveText(subject(TOTAL));
  await expect(row(page, TOTAL)).toBeInViewport();
});

test("VT1a : Ctrl+A sélectionne toute la boîte, lignes non affichées comprises", async ({ page }) => {
  await row(page, TOTAL).click();
  await page.keyboard.press("Control+a");
  await expectSelected(page, TOTAL);
});

test("VT1a : Maj+clic pour une plage, Ctrl+clic pour ajouter ou retirer", async ({ page }) => {
  await row(page, TOTAL - 2).click();
  await row(page, TOTAL - 7).click({ modifiers: ["Shift"] });
  await expectSelected(page, 6);
  await row(page, TOTAL - 4).click({ modifiers: ["Control"] });
  await expectSelected(page, 5);
  await row(page, TOTAL - 4).click({ modifiers: ["Control"] });
  await expectSelected(page, 6);
  await row(page, TOTAL - 20).click({ modifiers: ["Control"] });
  await expectSelected(page, 7);
});

test("VT1a : Maj+Page suivante étend la sélection au-delà des lignes affichées", async ({ page }) => {
  await row(page, TOTAL).click();
  for (let i = 0; i < 20; i++) await page.keyboard.press("Shift+PageDown");
  await expectSelected(page, 201);
  await expect(row(page, TOTAL - 200)).toBeInViewport();
  // Une flèche sans Maj revient à un seul message.
  await page.keyboard.press("ArrowDown");
  await expect(selectedSubjects(page)).toHaveText(subject(TOTAL - 201));
});

test("VT1a : glisser une sélection de trois messages vers un dossier", async ({ page }) => {
  await row(page, TOTAL).click();
  await row(page, TOTAL - 2).click({ modifiers: ["Shift"] });
  await expectSelected(page, 3);
  // Glisser joué par les événements HTML, comme pour le lot DO.
  const dataTransfer = await page.evaluateHandle(() => new DataTransfer());
  await list(page).locator('[draggable="true"]').filter({ hasText: subject(TOTAL) }).dispatchEvent("dragstart", { dataTransfer });
  const target = page.getByRole("tree").locator(".folder-row", { has: page.locator(".folder-name", { hasText: /^Factures$/ }) });
  await target.dispatchEvent("dragover", { dataTransfer });
  await target.dispatchEvent("drop", { dataTransfer });
  await expect(page.locator(".statusbar").getByText(/3 éléments déplacés vers « Factures »/)).toBeVisible();
  for (const n of [TOTAL, TOTAL - 1, TOTAL - 2]) await expect(row(page, n)).toHaveCount(0);
  await expect(row(page, TOTAL - 3)).toBeVisible();
});

test("VT1a : toute la boîte supprimée d'un coup", async ({ page }) => {
  await row(page, TOTAL).click();
  await page.keyboard.press("Control+a");
  await expectSelected(page, TOTAL);
  await page.keyboard.press("Delete");
  await expect(list(page).getByText("Aucun élément dans ce dossier.")).toBeVisible({ timeout: 15_000 });
});

test("VT1 : réglette des années au survol, jusqu'au plus ancien puis retour en tête", async ({ page }) => {
  // Un message par jour : la boîte couvre plusieurs années.
  await list(page).hover();
  const rail = page.getByRole("navigation", { name: "Aller à une année" });
  await expect(rail).toBeVisible();
  await rail.getByRole("button", { name: "Le plus ancien" }).click();
  await expect(row(page, 1)).toBeInViewport();
  await list(page).hover();
  await rail.getByRole("button").first().click();
  await expect(row(page, TOTAL)).toBeInViewport();
});

test("VT1 : Fin mène tout de suite au plus ancien message", async ({ page }) => {
  await row(page, TOTAL).click();
  await page.keyboard.press("End");
  await expect(selectedSubjects(page)).toHaveText(subject(1));
  await expect(row(page, 1)).toBeInViewport();
});

test("VT3 : recherche dans une grande boîte, la suite arrive au bout de la liste", async ({ page }) => {
  const search = page.getByPlaceholder("Rechercher partout");
  await search.fill("volumineux");
  await search.press("Enter");
  const header = page.locator(".search-header");
  // Première page du cache et résultats des serveurs : il en reste d'autres.
  await expect(header).toContainText("Plus de 300 trouvés");
  const toBottom = () =>
    list(page).evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
  // Chaque arrivée au bout demande la page suivante, jusqu'à la dernière.
  for (let i = 0; i < 100 && (await header.innerText()).includes("Plus de"); i++) {
    await toBottom();
    await page.waitForTimeout(50);
  }
  await expect(header).toContainText(`${TOTAL} trouvés`);
  await expect(header).not.toContainText("Plus de");
  // Puis le plus ancien, au bout de la liste complète. Dans les résultats,
  // l'objet suit le nom du dossier dans la même ligne : texte cherché en partie.
  const oldest = list(page).getByText(subject(1));
  for (let i = 0; i < 60 && (await oldest.count()) === 0; i++) {
    await toBottom();
    await page.waitForTimeout(50);
  }
  await oldest.scrollIntoViewIfNeeded();
  await expect(oldest).toBeVisible();
});

test("VT3 : la recherche dit quand des messages n'ont pas leur contenu ici", async ({ page }) => {
  await page.evaluate(() => localStorage.setItem("librix.demo.sansCorps", "12"));
  const search = page.getByPlaceholder("Rechercher partout");
  await search.fill("volumineux");
  await search.press("Enter");
  await expect(page.locator(".search-note")).toHaveText(
    "12 messages n'ont pas leur contenu sur cet ordinateur : ici, seuls leur objet, leur expéditeur et leurs destinataires sont parcourus.",
  );
  await page.keyboard.press("Escape");
  await expect(page.locator(".search-header")).toHaveCount(0);
  await expect(page.locator(".search-note")).toHaveCount(0);
});
