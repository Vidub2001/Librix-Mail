// Tests de src/preview.ts (lot AP) : `npm test`, lancé par `make audit`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { canPreview, nextZoom, previewKind, previewLabel } from "../../src/preview.ts";

const bytes = (...parts) => Uint8Array.from(parts.flatMap((p) => (typeof p === "string" ? [...p].map((c) => c.charCodeAt(0)) : p)));

test("AP : aperçu proposé pour les images courantes et les PDF, jamais pour le SVG", () => {
  for (const name of ["photo.png", "photo.JPG", "scan.jpeg", "anim.gif", "image.webp", "Rapport final.PDF"]) {
    assert.ok(canPreview(name), name);
  }
  for (const name of ["logo.svg", "ancien.bmp", "notes.txt", "facture.pdf.exe", "pdf", ".pdf", "sans-extension"]) {
    assert.ok(!canPreview(name), name);
  }
});

test("AP : type reconnu aux premiers octets, comme le backend", () => {
  assert.equal(previewKind(bytes("%PDF-1.7\n")), "application/pdf");
  assert.equal(previewKind(bytes([0x89], "PNG\r\n\x1a\n", [0, 0])), "image/png");
  assert.equal(previewKind(bytes([0xff, 0xd8, 0xff, 0xe0])), "image/jpeg");
  assert.equal(previewKind(bytes("GIF89a")), "image/gif");
  assert.equal(previewKind(bytes("RIFF", [0x1a, 0, 0, 0], "WEBPVP8 ")), "image/webp");
  assert.equal(previewKind(bytes("RIFF", [0x1a, 0, 0, 0], "WAVEfmt ")), null, "autre fichier RIFF");
  assert.equal(previewKind(bytes('<svg xmlns="http://www.w3.org/2000/svg"/>')), null);
  assert.equal(previewKind(bytes("MZ", [0x90, 0])), null);
  assert.equal(previewKind(new Uint8Array()), null);
});

test("AP : libellé de la fenêtre et paliers de zoom", () => {
  assert.equal(previewLabel(42, 3), "preview-42-3", "même libellé que windows::preview_label");
  assert.equal(nextZoom(1, 1), 1.25);
  assert.equal(nextZoom(1, -1), 0.75);
  assert.equal(nextZoom(1.1, 1), 1.25, "zoom libre (pleine largeur) : palier suivant");
  assert.equal(nextZoom(1.1, -1), 1);
  assert.equal(nextZoom(4, 1), 4, "pas au-delà de 400 %");
  assert.equal(nextZoom(0.25, -1), 0.25, "pas en deçà de 25 %");
});
