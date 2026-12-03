import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

const host = process.env.TAURI_DEV_HOST;

// Configuration recommandée par Tauri 2.
export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  // pdf.js (lot AP) utilise des `await` au niveau du module : ES2022, que
  // WebView2 et WebKitGTK prennent en charge depuis longtemps.
  // Préparé dès le démarrage du serveur de développement : sinon Vite le
  // découvre à la première ouverture d'un PDF et recharge la page.
  optimizeDeps: { esbuildOptions: { target: "es2022" }, include: ["pdfjs-dist", "pdfjs-dist/web/pdf_viewer.mjs"] },
  build: {
    target: "es2022",
    rollupOptions: {
      // Deux pages : l'application, et l'aperçu des pièces jointes (lot AP),
      // seule à charger pdf.js.
      input: {
        main: fileURLToPath(new URL("index.html", import.meta.url)),
        preview: fileURLToPath(new URL("preview.html", import.meta.url)),
      },
    },
  },
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host ? { protocol: "ws", host, port: 1421 } : undefined,
    // Le fuzzing (fuzz/) écrit des milliers de fichiers dans son corpus :
    // les surveiller épuiserait la limite du système (ENOSPC).
    watch: { ignored: ["**/src-tauri/**", "**/crates/**", "**/target/**", "**/fuzz/**"] },
  },
});
