// En-tête imprimé d'un message (lot IM).
import { test } from "node:test";
import assert from "node:assert/strict";

const { printLines } = await import("../../src/print.ts");
const { t } = await import("../../src/i18n.ts");
const { longDate } = await import("../../src/format.ts");

const message = (extra = {}) => ({
  id: 1,
  folderId: "a:INBOX",
  accountId: "a",
  fromName: "Marie Dupont",
  fromEmail: "marie@example.com",
  subject: "Repas",
  preview: "",
  date: 1_795_000_000,
  flags: {},
  hasAttachments: false,
  to: "Fabrice <fabrice@example.com>",
  bodyHtml: "",
  toList: ["fabrice@example.com"],
  ccList: [],
  replyTo: [],
  messageId: "",
  references: "",
  attachments: [],
  imagesAllowed: false,
  bodySimple: "",
  bodyText: "",
  ...extra,
});

test("IM : en-tête sans Cc ni pièce jointe", () => {
  assert.deepEqual(printLines(message()), [
    { label: t("De"), value: "Marie Dupont <marie@example.com>" },
    { label: t("À"), value: "Fabrice <fabrice@example.com>" },
    { label: t("Date"), value: longDate(1_795_000_000) },
  ]);
});

test("IM : Cc et pièces jointes ajoutés, expéditeur sans nom", () => {
  const lines = printLines(
    message({
      fromName: "marie@example.com",
      ccList: ["a@example.com", "b@example.com"],
      attachments: [
        { index: 0, name: "devis.pdf", size: 1, contentType: "application/pdf" },
        { index: 1, name: "plan.png", size: 1, contentType: "image/png" },
      ],
    }),
  );
  assert.deepEqual(
    lines.map((l) => l.label),
    [t("De"), t("À"), t("Cc"), t("Date"), t("Pièces jointes")],
  );
  assert.equal(lines[0].value, "marie@example.com");
  assert.equal(lines[2].value, "a@example.com, b@example.com");
  assert.equal(lines[4].value, "devis.pdf, plan.png");
});

test("S11 : règles d'impression du message retirées", async () => {
  const { withoutPrintRules } = await import("../../src/print.ts");
  const css =
    "p { color: red } @media print { .librix-print-head { display: none } div { content: 'x' } } " +
    "@media screen { a { color: blue } } @page { margin: 0 } @media screen, PRINT { b { x: y } } @import url(p.css) print; h1 { a: b }";
  const out = withoutPrintRules(css);
  assert.ok(!/print/i.test(out), out);
  assert.ok(!out.includes("@page"), out);
  assert.ok(out.includes("p { color: red }") && out.includes("@media screen { a { color: blue } }") && out.includes("h1 { a: b }"), out);
  assert.equal(withoutPrintRules("a { b: c }"), "a { b: c }");
  assert.equal(withoutPrintRules("@media print { a { b: c }"), "", "règle non fermée : retirée jusqu'au bout");
});
