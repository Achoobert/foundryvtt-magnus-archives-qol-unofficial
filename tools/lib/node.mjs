/** Node-only helpers for tests: config, the book PDFs, and the YAML pack source. */
import {existsSync} from "node:fs";
import {readdir, readFile} from "node:fs/promises";
import path from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";
import {load as loadYaml} from "js-yaml";
import {matchBooks} from "../../scripts/importer/match-books.mjs";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
export const BOOKS_PATH = path.join(ROOT, "books.json");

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

/**
 * Opens the books from PDF_DIR, matched as books.json lists them (see match-books.mjs).
 * Optional books with no PDF are left out. Returns
 * {pdfs: {<book id>: pdf.js document}, files: {<book id>: path}, skipped: [<book id>]}.
 */
export async function loadBooks(dir = PDF_DIR, books = null) {
  if (!existsSync(dir)) {
    throw new Error(`PDF folder not found: ${dir}. Set sourcePdfDir in fvtt.config.js or MAGNUS_PDF_DIR.`);
  }
  const defs = books ?? (await readJson(BOOKS_PATH));
  const names = (await readdir(dir)).filter((name) => name.toLowerCase().endsWith(".pdf")).sort();
  const entries = [];
  for (const name of names) {
    const file = path.join(dir, name);
    entries.push({name, file, pdf: await loadPdf(file)});
  }
  const {matched, missing, skipped} = matchBooks(defs, entries);
  const keep = new Set(Object.values(matched));
  await Promise.all(entries.filter((e) => !keep.has(e)).map((e) => e.pdf.loadingTask.destroy()));
  if (missing.length) {
    await Promise.all([...keep].map((e) => e.pdf.loadingTask.destroy()));
    const list = missing.map((b) => `"${b.label}" (${b.numPages ?? "unknown"} pages)`).join(", ");
    throw new Error(`No PDF in ${dir} matches ${list}.`);
  }
  const pdfs = {};
  const files = {};
  for (const [id, entry] of Object.entries(matched)) {
    pdfs[id] = entry.pdf;
    files[id] = entry.file;
  }
  return {pdfs, files, skipped: skipped.map((b) => b.id)};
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
