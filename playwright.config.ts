// Tests de l'interface (lot E4) : la version web en mode démonstration
// (src/mock.ts : comptes fictifs, aucun réseau), pilotée par un vrai Chromium.
// Lancement : make ui-test (ou npx playwright test).
import { defineConfig, devices } from "@playwright/test";

// Port du serveur de test (lot CI3) : pas 1430, pris par `npm run tauri dev`
// sur le poste ; l'agent Jenkins du même poste en prend encore un autre
// (UI_TEST_PORT dans le Jenkinsfile), pour ne gêner ni l'un ni l'autre.
const PORT = Number(process.env.UI_TEST_PORT ?? 1431);

export default defineConfig({
  testDir: "tests/ui",
  fullyParallel: true,
  forbidOnly: true,
  retries: 0,
  reporter: "list",
  // Attente d'une vérification : 15 s au lieu de 5. Sur l'agent d'intégration,
  // qui fait tourner la série deux fois avec trois processus, l'ouverture d'une
  // fenêtre (rédaction, aperçu) dépasse parfois 5 s ; un test qui passe n'en
  // est pas ralenti.
  expect: { timeout: 15_000 },
  use: {
    baseURL: `http://localhost:${PORT}`,
    // Textes vérifiés en français, heures stables.
    locale: "fr-FR",
    timezoneId: "Europe/Paris",
    trace: "retain-on-failure",
  },
  // Deux passages : le navigateur de test se présente par défaut comme un
  // Chrome sous Windows, où l'action d'un dialogue vient en premier ; le second
  // passage se présente comme WebKitGTK sous Linux, où le bouton sans danger
  // vient en premier (src/platform.ts lit l'agent utilisateur).
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    {
      name: "chromium-linux",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 900 },
        userAgent: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15",
      },
    },
  ],
  webServer: {
    command: `npx vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
