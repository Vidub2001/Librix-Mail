/**
 * Contrôles d'accessibilité exécutés dans la page (lot IF5) : contraste des
 * textes et nom accessible des commandes. Fonctions autonomes, passées à
 * `page.evaluate` : elles ne doivent rien employer d'extérieur à elles-mêmes.
 */

export interface ContrastIssue {
  text: string;
  where: string;
  color: string;
  background: string;
  ratio: number;
  needed: number;
}

/** Textes visibles dont le contraste est sous le seuil (4,5:1 ; 3:1 pour un grand texte). */
export function contrastIssues(): ContrastIssue[] {
  type Rgba = [number, number, number, number];
  const parse = (value: string): Rgba | null => {
    const m = /rgba?\(([^)]+)\)/.exec(value);
    if (!m) return null;
    const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
    return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
  };
  const over = (top: Rgba, under: Rgba): Rgba => {
    const a = top[3];
    return [top[0] * a + under[0] * (1 - a), top[1] * a + under[1] * (1 - a), top[2] * a + under[2] * (1 - a), 1];
  };
  const channel = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luminance = (c: Rgba) => 0.2126 * channel(c[0]) + 0.7152 * channel(c[1]) + 0.0722 * channel(c[2]);
  /** Fond réel : couches empilées jusqu'à une couche opaque ; `null` si une image s'en mêle. */
  const backgroundOf = (el: Element): Rgba | null => {
    const layers: Rgba[] = [];
    for (let node: Element | null = el; node; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (style.backgroundImage !== "none") return null;
      const bg = parse(style.backgroundColor);
      if (bg && bg[3] > 0) {
        layers.push(bg);
        if (bg[3] >= 1) break;
      }
    }
    let result: Rgba = [255, 255, 255, 1];
    for (const layer of layers.reverse()) result = over(layer, result);
    return result;
  };
  const visible = (el: Element) => {
    const rect = el.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return false;
    if (rect.bottom < 0 || rect.top > innerHeight || rect.right < 0 || rect.left > innerWidth) return false;
    for (let node: Element | null = el; node; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (style.visibility === "hidden" || style.display === "none" || Number(style.opacity) < 0.05) return false;
    }
    return true;
  };
  const seen = new Set<string>();
  const issues: ContrastIssue[] = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = (node.textContent ?? "").trim();
    const el = node.parentElement;
    if (!text || !el || !visible(el)) continue;
    // Une commande désactivée n'est pas tenue au contraste (WCAG 1.4.3).
    if (el.closest(":disabled, [aria-disabled='true']")) continue;
    const style = getComputedStyle(el);
    const fg = parse(style.color);
    const bg = backgroundOf(el);
    if (!fg || !bg) continue;
    let opacity = 1;
    for (let n: Element | null = el; n; n = n.parentElement) opacity *= Number(getComputedStyle(n).opacity);
    const shown = over([fg[0], fg[1], fg[2], fg[3] * opacity], bg);
    const l1 = luminance(shown);
    const l2 = luminance(bg);
    const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    const size = Number.parseFloat(style.fontSize);
    const bold = Number(style.fontWeight) >= 700;
    const needed = size >= 24 || (bold && size >= 18.66) ? 3 : 4.5;
    if (ratio >= needed) continue;
    const where = `${el.tagName.toLowerCase()}${typeof el.className === "string" && el.className ? "." + el.className.trim().split(/\s+/).slice(0, 2).join(".") : ""}`;
    const key = `${where}|${style.color}|${bg.join()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    issues.push({
      text: text.slice(0, 30),
      where,
      color: style.color,
      background: `rgb(${bg.slice(0, 3).map(Math.round).join(", ")})`,
      ratio: Math.round(ratio * 100) / 100,
      needed,
    });
  }
  return issues;
}

/** Commandes visibles sans nom accessible (ni texte, ni aria-label, ni title, ni libellé associé). */
export function unnamedControls(): string[] {
  const result: string[] = [];
  const controls = document.querySelectorAll("button, a[href], input, select, textarea, [role='button'], [role='menuitem'], [role='tab'], [role='checkbox'], [role='switch'], [role='combobox']");
  for (const el of controls) {
    const rect = el.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) continue;
    if (el instanceof HTMLInputElement && el.type === "hidden") continue;
    const labelledBy = (el.getAttribute("aria-labelledby") ?? "")
      .split(/\s+/)
      .map((id) => document.getElementById(id)?.textContent ?? "")
      .join("")
      .trim();
    const labels = "labels" in el ? Array.from((el as HTMLInputElement).labels ?? []).map((l) => l.textContent ?? "").join("").trim() : "";
    const name =
      (el.getAttribute("aria-label") ?? "").trim() ||
      labelledBy ||
      labels ||
      (el.getAttribute("title") ?? "").trim() ||
      (el.getAttribute("placeholder") ?? "").trim() ||
      (el.textContent ?? "").trim() ||
      (el.querySelector("img[alt]")?.getAttribute("alt") ?? "").trim();
    if (name) continue;
    result.push(`${el.tagName.toLowerCase()}${typeof el.className === "string" && el.className ? "." + el.className.trim().split(/\s+/).slice(0, 2).join(".") : ""}`);
  }
  return [...new Set(result)];
}
