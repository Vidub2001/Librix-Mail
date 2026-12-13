// Accessibilité (lot IF5) : dans les six apparences (trois thèmes, en clair et
// en sombre), aucun texte sous le contraste demandé par la charte et aucune
// commande sans nom accessible, sur les écrans principaux.
import { expect, test, type Page } from "@playwright/test";
import { contrastIssues, unnamedControls } from "./a11y";

const THEMES = ["classic", "graphite", "mist"] as const;
const MODES = ["light", "dark"] as const;

/** Relève l'écran affiché ; chaque défaut est préfixé du nom de l'écran. */
async function check(page: Page, screen: string, found: string[]) {
  // Un texte qui apparaît en fondu serait mesuré à mi-course : on le laisse finir.
  await page.waitForTimeout(400);
  for (const issue of await page.evaluate(contrastIssues)) {
    found.push(`${screen} : contraste ${issue.ratio} (< ${issue.needed}) pour « ${issue.text} » (${issue.where}, ${issue.color} sur ${issue.background})`);
  }
  for (const control of await page.evaluate(unnamedControls)) found.push(`${screen} : commande sans nom (${control})`);
}

for (const theme of THEMES) {
  for (const mode of MODES) {
    test(`IF5 : contrastes et noms accessibles, thème ${theme} ${mode}`, async ({ page }) => {
      // Une dizaine d'écrans mesurés à la suite : 20 à 30 s sur un agent chargé,
      // contre 30 s de délai par défaut (Jenkins, 13 décembre 2026). Délai triplé.
      test.slow();
      await page.addInitScript(
        ([name, m]) => {
          localStorage.setItem("librix.themeName", name);
          localStorage.setItem("librix.theme", m);
        },
        [theme, mode],
      );
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/");
      const found: string[] = [];
      const list = page.getByRole("listbox", { name: "Messages" });
      await list.getByRole("option").first().click();
      await expect(page.locator(".reading-head")).toBeVisible();
      await check(page, "courrier", found);

      await list.getByRole("option").first().click({ button: "right" });
      await expect(page.getByRole("menu").first()).toBeVisible();
      await check(page, "menu contextuel", found);
      await page.keyboard.press("Escape");

      await page.keyboard.press("Control+k");
      await expect(page.getByRole("dialog", { name: "Palette de commandes" })).toBeVisible();
      await check(page, "palette de commandes", found);
      await page.keyboard.press("Escape");

      await page.getByRole("button", { name: "Agenda", exact: true }).click();
      await expect(page.locator(".cal-toolbar")).toBeVisible();
      await check(page, "agenda, semaine", found);
      await page.locator(".cal-modes").getByText("Mois", { exact: true }).click();
      await check(page, "agenda, mois", found);

      await page.getByRole("button", { name: "Contacts", exact: true }).click();
      await page.locator(".contacts-cards").getByText("Marie Dupont").click();
      await check(page, "contacts", found);

      await page.getByRole("button", { name: "Comptes et paramètres" }).click();
      const nav = page.locator(".settings-nav-item:enabled");
      await expect(nav.first()).toBeVisible();
      for (let i = 0; i < (await nav.count()); i++) {
        await nav.nth(i).click();
        await expect(page.locator(".settings-pane")).toBeVisible();
        await check(page, `paramètres, ${(await nav.nth(i).textContent())?.trim()}`, found);
      }
      expect(found).toEqual([]);
    });
  }
}

for (const mode of MODES) {
  test(`IF5 : contraste accru demandé par le système, ${mode}`, async ({ page }) => {
    await page.addInitScript((m) => localStorage.setItem("librix.theme", m), mode);
    await page.emulateMedia({ contrast: "more", reducedMotion: "reduce" });
    await page.goto("/");
    const list = page.getByRole("listbox", { name: "Messages" });
    await list.getByRole("option").first().click();
    await expect(page.locator(".reading-head")).toBeVisible();
    // Le thème renforce bordures et filets jusqu'à la bordure « accessible ».
    const strokes = await page.locator(".fui-FluentProvider").first().evaluate((el) => {
      const style = getComputedStyle(el);
      return [style.getPropertyValue("--colorNeutralStroke2").trim(), style.getPropertyValue("--colorNeutralStrokeAccessible").trim()];
    });
    expect(strokes[0]).toBe(strokes[1]);
    // La sélection a un cadre, plus seulement un fond.
    await expect(list.locator(".msg.selected").first()).toHaveCSS("outline-style", "solid");
    const found: string[] = [];
    await check(page, "courrier", found);
    await page.getByRole("button", { name: "Agenda", exact: true }).click();
    await expect(page.locator(".cal-toolbar")).toBeVisible();
    await check(page, "agenda", found);
    expect(found).toEqual([]);
  });
}

test("IF5 : contraste élevé imposé par le système (forced-colors)", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active", reducedMotion: "reduce" });
  await page.goto("/");
  const list = page.getByRole("listbox", { name: "Messages" });
  await list.getByRole("option").first().click();
  // Le fond de sélection disparaît : un cadre le remplace.
  await expect(list.locator(".msg.selected").first()).toHaveCSS("outline-style", "solid");
  await expect(page.locator(".navrail-entry.active")).toHaveCSS("outline-style", "solid");
  // Les couleurs de données sont gardées.
  await expect(list.locator(".msg-account-dot").first()).toHaveCSS("forced-color-adjust", "none");
  await page.getByRole("button", { name: "Agenda", exact: true }).click();
  await expect(page.locator(".cal-event").first()).toHaveCSS("forced-color-adjust", "none");
});
