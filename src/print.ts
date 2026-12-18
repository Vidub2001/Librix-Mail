// Impression d'un message (lot IM) : en-tête (objet, expéditeur,
// destinataires, date, pièces jointes) au-dessus du corps tel qu'il est
// affiché, dans un document inerte. L'en-tête est écrit par `textContent` :
// rien du message n'y est interprété comme du HTML.
import { longDate } from "./format";
import { t } from "./i18n";
import { personText, recipients } from "./recipients";
import type { Message } from "./types";

export interface PrintLine {
  label: string;
  value: string;
}

/** Lignes de l'en-tête imprimé, dans l'ordre ; Cc et pièces jointes seulement s'il y en a. */
export function printLines(m: Message): PrintLine[] {
  const from = m.fromName && m.fromName !== m.fromEmail ? `${m.fromName} <${m.fromEmail}>` : m.fromEmail;
  const lines: PrintLine[] = [
    { label: t("De"), value: from },
    { label: t("À"), value: recipients(m).to.map(personText).join(", ") },
  ];
  const cc = recipients(m).cc;
  if (cc.length > 0) lines.push({ label: t("Cc"), value: cc.map(personText).join(", ") });
  lines.push({ label: t("Date"), value: longDate(m.date) });
  if (m.attachments.length > 0) {
    lines.push({ label: t("Pièces jointes"), value: m.attachments.map((a) => a.name).join(", ") });
  }
  return lines;
}

/** Marges de la page imprimée (les règles `@page` du message sont retirées). */
const PAGE_CSS = "@page { margin: 15mm; } body { padding: 0; }";

/**
 * Styles de l'en-tête, dans sa racine fantôme : le CSS du message n'y entre
 * pas. `:host` en `!important` l'emporte sur toute règle du message visant
 * l'élément qui la porte (audit S11 : en-tête masqué, recouvert, déplacé ou
 * complété par `::before`).
 */
const HEAD_CSS = `
:host { all: initial !important; display: block !important; position: static !important; visibility: visible !important;
  opacity: 1 !important; transform: none !important; filter: none !important; clip-path: none !important;
  margin: 0 0 14px !important; padding: 0 !important; height: auto !important; max-height: none !important;
  overflow: visible !important; float: none !important; background: #fff !important; }
:host::before, :host::after { content: none !important; display: none !important; }
.librix-print-head { display: block; padding: 0 0 10px; border-bottom: 1px solid #8a8886; color: #000; background: #fff;
  font-family: system-ui, sans-serif; }
h1 { font-size: 18px; line-height: 1.3; margin: 0 0 8px; color: #000; }
dl { display: grid; grid-template-columns: max-content 1fr; gap: 2px 12px; margin: 0; font-size: 12px; color: #000; }
dt { font-weight: 600; }
dd { margin: 0; overflow-wrap: anywhere; }
`;

/** Ce qui ne doit jamais bouger l'en-tête : la page et le corps. */
const ROOT_STYLE = "display: block !important; transform: none !important; zoom: 1 !important; writing-mode: horizontal-tb !important;";

/**
 * Le contenu du message, dans un bloc qui le confine (`contain: paint`) : rien
 * du message ne peut se peindre par-dessus l'en-tête, ni le recouvrir par une
 * position fixe (audit S11).
 */
const CONTENT_STYLE =
  "display: block !important; contain: paint !important; position: relative !important; inset: auto !important; " +
  "margin: 0 !important; transform: none !important; translate: none !important; rotate: none !important; " +
  "scale: none !important; float: none !important; zoom: 1 !important;";

/**
 * Feuille de style du message sans ses règles d'impression (`@media … print`)
 * ni `@page` : imprimé, le message garde l'aspect qu'il a à l'écran (audit S11).
 */
export function withoutPrintRules(css: string): string {
  let out = "";
  let i = 0;
  while (i < css.length) {
    const at = css.indexOf("@", i);
    if (at < 0) {
      out += css.slice(i);
      break;
    }
    out += css.slice(i, at);
    const open = css.indexOf("{", at);
    const semi = css.indexOf(";", at);
    const prelude = css.slice(at, open < 0 ? css.length : open).toLowerCase();
    const media = prelude.startsWith("@media") && /\bprint\b/.test(prelude);
    const page = prelude.startsWith("@page");
    const importPrint = prelude.startsWith("@import") && /\bprint\b/.test(prelude);
    if (importPrint && semi >= 0 && (open < 0 || semi < open)) {
      i = semi + 1;
      continue;
    }
    if ((media || page) && open >= 0) {
      let depth = 0;
      let j = open;
      for (; j < css.length; j++) {
        if (css[j] === "{") depth++;
        else if (css[j] === "}" && --depth === 0) break;
      }
      i = j + 1;
      continue;
    }
    out += "@";
    i = at + 1;
  }
  return out;
}

/** Suffixe tiré au hasard : le nom de l'élément de l'en-tête change à chaque impression. */
function randomName(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Ajoute l'en-tête et la mise en page d'impression au document du corps.
 * L'en-tête est hors de portée du CSS du message (audit S11) : dans une racine
 * fantôme déclarative, sous un élément au nom tiré au hasard, au-dessus d'un
 * bloc qui confine le message ; les règles d'impression du message sont retirées.
 */
export function addPrintHead(doc: Document, m: Message): void {
  for (const style of Array.from(doc.querySelectorAll("style"))) {
    if (/\bprint\b/i.test(style.getAttribute("media") ?? "")) style.remove();
    else style.textContent = withoutPrintRules(style.textContent ?? "");
  }
  for (const link of Array.from(doc.querySelectorAll("link"))) link.remove();

  const head = doc.createElement("header");
  head.className = "librix-print-head";
  const title = doc.createElement("h1");
  title.textContent = m.subject || t("(sans objet)");
  const list = doc.createElement("dl");
  for (const line of printLines(m)) {
    const label = doc.createElement("dt");
    label.textContent = line.label;
    const value = doc.createElement("dd");
    value.textContent = line.value;
    list.append(label, value);
  }
  head.append(title, list);
  const headStyle = doc.createElement("style");
  headStyle.textContent = HEAD_CSS;
  const template = doc.createElement("template");
  template.setAttribute("shadowrootmode", "open");
  template.content.append(headStyle, head);
  const host = doc.createElement(`librix-print-${randomName()}`);
  host.append(template);

  const content = doc.createElement("div");
  content.setAttribute("style", CONTENT_STYLE);
  content.append(...Array.from(doc.body.childNodes));
  doc.body.replaceChildren(host, content);
  for (const root of [doc.documentElement, doc.body]) {
    root.setAttribute("style", `${root.getAttribute("style") ?? ""};${ROOT_STYLE}`);
  }
  const page = doc.createElement("style");
  page.textContent = PAGE_CSS;
  doc.head.append(page);
}
