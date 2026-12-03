import {defineConfig} from "cypress";
import {pathToFileURL} from "node:url";
import path from "node:path";
import {readdirSync} from "node:fs";
import {applyChromeLaunchArgs} from "./cypress/chrome-launch-args.js";

let fvttConfig;
try {
  const configPath = path.resolve(import.meta.dirname, "..", "..", "fvtt.config.js");
  ({default: fvttConfig} = await import(pathToFileURL(configPath).href));
} catch {
  fvttConfig = undefined;
}

const baseUrl = process.env.FOUNDRY_BASE_URL || fvttConfig?.baseURL || "http://localhost:30000";
const adminPassword = process.env.FOUNDRY_ADMIN_KEY || process.env.FOUNDRY_PASSWORD || fvttConfig?.adminPassword || "";
const foundryWorld = process.env.FOUNDRY_WORLD || fvttConfig?.testWorldName || "magnusarchivesv1";
const gmPassword = process.env.FOUNDRY_GM_PASSWORD || fvttConfig?.gmPassword || "";

// Your own copies of the books, used to rebuild the importer's packs; never committed.
// Relative paths are from the repo root.
const pdfDir = path.resolve(
  import.meta.dirname,
  "..",
  "..",
  process.env.MAGNUS_PDF_DIR || fvttConfig?.sourcePdfDir || "../source magnus archives pdfs"
);

const isCiRun = process.env.CI === "true" || process.env.CYPRESS_CI === "1";

export default defineConfig({
  e2e: {
    baseUrl,
    ...(isCiRun
      ? {
          video: false,
          screenshotOnRunFailure: true,
          defaultCommandTimeout: 120000,
          requestTimeout: 15000,
          responseTimeout: 15000,
          pageLoadTimeout: 60000,
          retries: {runMode: 2, openMode: 0}
        }
      : {}),
    setupNodeEvents(on, config) {
      on("before:browser:launch", (browser, launchOptions) => {
        if (browser.name === "chrome" || browser.name === "chromium") {
          applyChromeLaunchArgs(launchOptions);
        }
        return launchOptions;
      });
      on("task", {
        log(message) {
          console.log(message);
          return null;
        },
        listPdfs() {
          try {
            return readdirSync(pdfDir)
              .filter((name) => name.toLowerCase().endsWith(".pdf"))
              .map((name) => path.join(pdfDir, name));
          } catch {
            return [];
          }
        }
      });
      return config;
    }
  },
  env: {PDF_DIR: pdfDir, ADMIN_PASSWORD: adminPassword, FOUNDRY_WORLD: foundryWorld, GM_PASSWORD: gmPassword},
  viewportWidth: 1366,
  viewportHeight: 768
});
