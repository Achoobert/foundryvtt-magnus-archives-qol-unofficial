import {existsSync, readFileSync} from "node:fs";
import path from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

const CONFIG_PATH = path.join(ROOT, "fvtt.config.js");

if (!existsSync(CONFIG_PATH)) {
  console.error("Missing fvtt.config.js. Copy fvtt.config.example.js to fvtt.config.js and fill in your local paths.");
  process.exit(1);
}

const {default: config} = await import(pathToFileURL(CONFIG_PATH).href);

if (!config.userDataPath || config.userDataPath === "/path/to/FoundryVTT") {
  console.error("fvtt.config.js still has the placeholder userDataPath. Set it to your Foundry user data folder.");
  process.exit(1);
}

export {config};
export const DATA_DIR = path.join(config.userDataPath, "Data");
export const MODULE_ID = JSON.parse(readFileSync(path.join(ROOT, "module.json"), "utf8")).id;
export const QUENCH_MODULE_ID = JSON.parse(readFileSync(path.join(ROOT, "tests", "quench", "module.json"), "utf8")).id;
export const TARGET = path.join(DATA_DIR, "modules", MODULE_ID);

// Everything Foundry needs to serve the module. No build step: shipped as-is.
// Keep in sync with the zip list in the release workflow.
export const ENTRIES = [
  "module.json",
  "scripts",
  "styles",
  "lang",
  "assets",
  "packs",
  "data",
  "packs.json",
  "books.json",
  "images.json",
  "vendor",
  "LICENSE.md",
  "README.md"
];
