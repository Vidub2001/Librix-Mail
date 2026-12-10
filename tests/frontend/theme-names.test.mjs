// Thèmes (lot IFT) : choix mémorisé et couleurs du corps des messages.
import { test } from "node:test";
import assert from "node:assert/strict";

const { THEME_NAMES, THEME_NAME_KEY, bodyColors, parseThemeName, setThemeName, themeName } = await import("../../src/theme-names.ts");
const { wrapBody, wrapText } = await import("../../src/format.ts");

/** Contraste WCAG entre deux couleurs `#rgb` ou `#rrggbb`. */
function contrast(a, b) {
  const lum = (hex) => {
    const h = hex.length === 4 ? hex.replace(/[0-9a-f]/gi, "$&$&") : hex;
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const v = parseInt(h.slice(i, i + 2), 16) / 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

test("IFT : Classique par défaut, et pour une valeur inconnue", () => {
  assert.equal(themeName(), "classic", "rien d'enregistré : Classique");
  assert.equal(parseThemeName(null), "classic");
  assert.equal(parseThemeName("encre"), "classic");
  assert.equal(parseThemeName("graphite"), "graphite");
  assert.equal(parseThemeName("mist"), "mist");
  assert.deepEqual([...THEME_NAMES], ["classic", "graphite", "mist"]);
});

test("IFT : le choix du thème est mémorisé et appliqué aussitôt", () => {
  setThemeName("mist");
  assert.equal(themeName(), "mist");
  assert.equal(localStorage.getItem(THEME_NAME_KEY), "mist");
  setThemeName("classic");
  assert.equal(themeName(), "classic");
});

test("IFT : texte et liens du corps d'un message lisibles dans les six apparences", () => {
  for (const name of THEME_NAMES) {
    for (const dark of [false, true]) {
      const c = bodyColors(name, dark);
      const where = `${name} ${dark ? "sombre" : "clair"}`;
      assert.ok(contrast(c.text, c.background) >= 4.5, `texte, ${where}`);
      assert.ok(contrast(c.link, c.background) >= 4.5, `liens, ${where}`);
    }
  }
});

test("IFT : le corps d'un message prend les couleurs du thème", () => {
  // Classique : inchangé.
  assert.match(wrapBody("<p>x</p>", false, true), /color: #e4e6eb; background: #1d1e22; color-scheme: dark;/);
  assert.match(wrapBody("<p>x</p>"), /color: #242424; background: #fff;/);
  // Thème donné.
  assert.match(wrapBody("<p>x</p>", false, true, "graphite"), /background: #202124; color-scheme: dark;/);
  assert.match(wrapText("a < b", true, "mist"), /background: #18283a;/);
  // Thème choisi, sans le donner.
  setThemeName("graphite");
  assert.match(wrapBody("<p>x</p>", false, true), /background: #202124;/);
  assert.match(wrapBody("<p>x</p>"), /a \{ color: #0b5cad; \}/);
  setThemeName("classic");
});
