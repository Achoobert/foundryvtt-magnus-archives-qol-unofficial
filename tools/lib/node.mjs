/** Node-only helpers for seal and tests: config, PDFs, YAML pack source. */
import {existsSync} from "node:fs";
import {readdir, readFile} from "node:fs/promises";
import path from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";
import {load as loadYaml} from "js-yaml";
import {bookTexts, matchesBook} from "../../scripts/importer/key.mjs";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
export const BLOB_PATH = path.join(ROOT, "data", "content.bin");
export const BOOKS_PATH = path.join(ROOT, "books.json");

/** The books that together form the key. Pages are 1-based PDF page indexes holding body text. */
export const BOOK_DEFS = [
  {id: "core", label: "The Magnus Archives Roleplaying Game (core rulebook)", numPages: 386, pages: [7, 67, 100]},
  {id: "players-guide", label: "The Magnus Archives Player's Guide", numPages: 50, pages: [7, 25, 45]},
  {id: "make-your-statement", label: "Make Your Statement", numPages: 130, pages: [7, 67, 100]}
];

async function loadConfig() {
  const file = path.join(ROOT, "fvtt.config.js");
  if (!existsSync(file)) return {};
  return (await import(pathToFileURL(file).href)).default ?? {};
}

const config = await loadConfig();
const resolve = (value, fallback) => path.resolve(ROOT, process.env[value.env] || config[value.key] || fallback);
export const PDF_DIR = resolve({env: "MAGNUS_PDF_DIR", key: "sourcePdfDir"}, "../source magnus archives pdfs");
export const YML_DIR = resolve({env: "MAGNUS_YML_DIR", key: "ymlSourceDir"}, "yml_source");

export function readJson(file) {
  return readFile(file, "utf8").then(JSON.parse);
}

let pdfjs;
async function getPdfJs() {
  pdfjs ??= await import("pdfjs-dist/legacy/build/pdf.mjs");
  return pdfjs;
}

export async function loadPdf(file) {
  const {getDocument} = await getPdfJs();
  const data = new Uint8Array(await readFile(file));
  return getDocument({data, verbosity: 0, isEvalSupported: false}).promise;
}

/** Every PDF in PDF_DIR as {file, pdf}. Throws naming the folder if it's missing. */
export async function loadPdfDir(dir = PDF_DIR) {
  if (!existsSync(dir)) {
    throw new Error(`PDF folder not found: ${dir}. Set sourcePdfDir in fvtt.config.js or MAGNUS_PDF_DIR.`);
  }
  const files = (await readdir(dir)).filter((name) => name.toLowerCase().endsWith(".pdf")).sort();
  return Promise.all(
    files.map(async (name) => ({file: path.join(dir, name), pdf: await loadPdf(path.join(dir, name))}))
  );
}

/**
 * Page texts per book in `books` order, picking each book's PDF from `pdfs`.
 * With `verify`, books must carry check hashes and the PDF must match them.
 */
export async function textsForBooks(pdfs, books, {verify = true} = {}) {
  const out = [];
  for (const book of books) {
    let found = null;
    for (const {file, pdf} of pdfs) {
      if (pdf.numPages !== book.numPages) continue;
      const texts = await bookTexts(pdf, book);
      if (!verify || (await matchesBook(pdf.numPages, texts, book))) {
        found = {file, texts};
        break;
      }
    }
    if (!found) throw new Error(`No PDF matches "${book.label}" (${book.numPages} pages).`);
    out.push(found);
  }
  return out;
}

async function ymlFiles(dir) {
  const entries = await readdir(dir, {withFileTypes: true, recursive: true});
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".yml"))
    .map((entry) => path.join(entry.parentPath, entry.name))
    .sort();
}

/** One pack's YAML source as {folders, docs}, in stable path order. */
export async function readPackSource(name, dir = YML_DIR) {
  const packDir = path.join(dir, name);
  if (!existsSync(packDir)) throw new Error(`No YAML source for pack "${name}" at ${packDir}.`);
  const folders = [];
  const docs = [];
  for (const file of await ymlFiles(packDir)) {
    const doc = loadYaml(await readFile(file, "utf8"));
    (String(doc._key).startsWith("!folders!") ? folders : docs).push(doc);
  }
  return {folders, docs};
}

/** Every pack in packs.json, keyed by pack name. */
export async function readAllPackSources(packList, dir = YML_DIR) {
  const packs = {};
  for (const {name} of packList) packs[name] = await readPackSource(name, dir);
  return packs;
}
