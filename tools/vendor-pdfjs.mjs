#!/usr/bin/env node
/**
 * Copies pdf.js from node_modules into vendor/pdfjs. Foundry loads module code as native
 * ES modules with no bundling, so the browser build is shipped as-is. Node (seal, tests)
 * reads node_modules/pdfjs-dist at the same pinned version, so both extract the same text.
 *
 * Run: pnpm vendor:pdfjs (after changing the pdfjs-dist version in package.json)
 */
import {copyFile, mkdir, readFile, writeFile} from "node:fs/promises";
import path from "node:path";
import {ROOT} from "./lib/node.mjs";

const SOURCE = path.join(ROOT, "node_modules", "pdfjs-dist");
const DEST = path.join(ROOT, "vendor", "pdfjs");
const {version} = JSON.parse(await readFile(path.join(SOURCE, "package.json"), "utf8"));

await mkdir(DEST, {recursive: true});
await copyFile(path.join(SOURCE, "build", "pdf.min.mjs"), path.join(DEST, "pdf.mjs"));
await copyFile(path.join(SOURCE, "build", "pdf.worker.min.mjs"), path.join(DEST, "pdf.worker.mjs"));
await writeFile(
  path.join(DEST, "NOTICE.md"),
  `\`pdf.mjs\` and \`pdf.worker.mjs\` are pdfjs-dist ${version} (Mozilla's PDF.js, \`build/*.min.mjs\`),
licensed under the Apache License 2.0. Vendored because Foundry loads module code as native ES
modules with no bundling step.

To update: change the pdfjs-dist version in package.json, \`pnpm install\`, \`pnpm vendor:pdfjs\`, then
\`pnpm seal\` and \`pnpm test\` (a new pdf.js can extract page text differently, which changes the key).
`
);
console.log(`Vendored pdfjs-dist ${version} -> vendor/pdfjs`);
