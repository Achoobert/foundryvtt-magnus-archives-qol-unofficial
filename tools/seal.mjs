#!/usr/bin/env node
/**
 * Encrypts the YAML pack source into data/content.bin, keyed to the three PDFs, and writes the
 * public books.json (page counts, key pages, per-page check hashes).
 *
 * Dev only: needs the PDFs (sourcePdfDir) and yml_source/ locally.
 * Run: pnpm seal
 */
import {mkdir, writeFile} from "node:fs/promises";
import path from "node:path";
import {checkHash, seal} from "../scripts/importer/key.mjs";
import {
  BLOB_PATH,
  BOOK_DEFS,
  BOOKS_PATH,
  ROOT,
  loadPdfDir,
  readAllPackSources,
  readJson,
  textsForBooks
} from "./lib/node.mjs";

const MIN_PAGE_CHARS = 500;

const {packs: packList} = await readJson(path.join(ROOT, "packs.json"));
const pdfs = await loadPdfDir();
const found = await textsForBooks(pdfs, BOOK_DEFS, {verify: false});

const books = [];
for (const [i, def] of BOOK_DEFS.entries()) {
  const {file, texts} = found[i];
  texts.forEach((text, j) => {
    if (text.length < MIN_PAGE_CHARS) {
      throw new Error(`${def.label} page ${def.pages[j]} has only ${text.length} chars of text; pick a fuller page.`);
    }
  });
  books.push({...def, check: await Promise.all(texts.map(checkHash))});
  console.log(`${def.id}: ${path.basename(file)} (pages ${def.pages.join(", ")})`);
}

const packs = await readAllPackSources(packList);
const blob = await seal(
  {version: 1, packs},
  found.map((f) => f.texts)
);

await mkdir(path.dirname(BLOB_PATH), {recursive: true});
await writeFile(BLOB_PATH, blob);
await writeFile(BOOKS_PATH, `${JSON.stringify(books, null, 2)}\n`);

const counts = Object.entries(packs).map(([name, p]) => `${name} ${p.docs.length}`);
console.log(`Sealed ${counts.join(", ")} -> data/content.bin (${blob.length} bytes)`);
