/**
 * Every images.json entry is exactly one decodable picture in the real PDF. Needs the PDFs
 * locally (see fvtt.config.js), like content.test.mjs.
 */
import assert from "node:assert/strict";
import path from "node:path";
import {before, describe, it} from "node:test";
import {findImages} from "../scripts/importer/images.mjs";
import {BOOKS_PATH, ROOT, loadPdfDir, readJson} from "./lib/node.mjs";

describe("images.json art", () => {
  let books, imageList, pdfs, OPS;

  before(async () => {
    books = await readJson(BOOKS_PATH);
    imageList = await readJson(path.join(ROOT, "images.json"));
    pdfs = await loadPdfDir();
    ({OPS} = await import("pdfjs-dist/legacy/build/pdf.mjs"));
  });

  it("entries have unique names and name a known book", () => {
    const ids = new Set(books.map((b) => b.id));
    assert.equal(new Set(imageList.map((e) => e.name)).size, imageList.length);
    for (const entry of imageList) {
      assert.ok(ids.has(entry.book), `${entry.name}: unknown book ${entry.book}`);
      assert.match(entry.name, /^[a-z0-9-]+$/, `${entry.name}: use a safe file name`);
    }
  });

  it("each entry decodes to one masked RGBA image of its size", async () => {
    for (const book of books) {
      const entries = imageList.filter((e) => e.book === book.id);
      if (!entries.length) continue;
      const found = pdfs.find((p) => p.pdf.numPages === book.numPages);
      assert.ok(found, `PDF for ${book.id}`);
      for (const {entry, image, error} of await findImages(found.pdf, entries, OPS)) {
        assert.equal(error, undefined, `${entry.name}: ${error}`);
        assert.equal(image.width, entry.width, entry.name);
        assert.equal(image.height, entry.height, entry.name);
        assert.equal(image.data.length, entry.width * entry.height * 4, `${entry.name} is RGBA`);
      }
    }
  });
});
