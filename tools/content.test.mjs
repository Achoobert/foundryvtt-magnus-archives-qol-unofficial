/**
 * Round trip: the real PDFs unlock data/content.bin, and what comes out is exactly the
 * YAML pack source. Needs the PDFs and yml_source/ locally (see fvtt.config.js).
 */
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import path from "node:path";
import {before, describe, it} from "node:test";
import {unseal} from "../scripts/importer/key.mjs";
import {BLOB_PATH, BOOKS_PATH, ROOT, loadPdfDir, readAllPackSources, readJson, textsForBooks} from "./lib/node.mjs";

describe("sealed content", () => {
  let blob, books, packList, pdfs, texts;

  before(async () => {
    blob = await readFile(BLOB_PATH);
    books = await readJson(BOOKS_PATH);
    ({packs: packList} = await readJson(path.join(ROOT, "packs.json")));
    pdfs = await loadPdfDir();
    texts = (await textsForBooks(pdfs, books)).map((f) => f.texts);
  });

  it("books.json lists every key page with a check hash", () => {
    assert.deepEqual(
      books.map((b) => b.id),
      ["core", "players-guide", "make-your-statement"]
    );
    for (const book of books) assert.equal(book.check.length, book.pages.length);
  });

  it("holds no book text in the clear", () => {
    const raw = blob.toString("latin1");
    for (const needle of ["Binary", "Investigator", "passcode", "cyphersystem", "magnus-archives-qol-unofficial"]) {
      assert.equal(raw.includes(needle), false, `found "${needle}" in content.bin`);
    }
  });

  it("the three PDFs unlock exactly the YAML source", async () => {
    const content = await unseal(blob, texts);
    assert.equal(content.version, 1);
    assert.deepEqual(
      Object.keys(content.packs),
      packList.map((p) => p.name)
    );
    const source = await readAllPackSources(packList);
    for (const {name} of packList) assert.deepEqual(content.packs[name], source[name], `pack ${name}`);
  });

  it("a wrong book (free preview in place of the Player's Guide) does not unlock", async () => {
    const preview = pdfs.find((p) => p.pdf.numPages === 18);
    assert.ok(preview, "free preview PDF not found in sourcePdfDir");
    const fake = {...books[1], numPages: 18, pages: [7, 10, 15]};
    const [{texts: wrong}] = await textsForBooks([preview], [fake], {verify: false});
    await assert.rejects(unseal(blob, [texts[0], wrong, texts[2]]), /don't unlock/);
  });

  it("books must be in books.json order", async () => {
    await assert.rejects(unseal(blob, [texts[1], texts[0], texts[2]]), /don't unlock/);
  });
});

describe("link rewrite", () => {
  it("points every old module pack link at the world packs and leaves icon paths alone", async () => {
    const {rewriteLinks} = await import("../scripts/importer/unlock.mjs");
    const {packs: packList} = await readJson(path.join(ROOT, "packs.json"));
    const names = packList.map((p) => p.name);
    const content = {packs: await readAllPackSources(packList)};
    const before = JSON.stringify(content);
    const after = JSON.stringify(rewriteLinks(content, names));
    for (const name of names) {
      assert.equal(after.includes(`magnus-archives-qol-unofficial.${name}`), false, `old link to ${name} left`);
    }
    assert.ok(after.includes("Compendium.world.ma-cyphers.Item."));
    assert.ok(after.includes("Compendium.world.ma-focus-abilities.Item."));
    const icons = (s) => s.match(/modules\/magnus-archives-qol-unofficial\/assets\//g)?.length ?? 0;
    assert.ok(icons(before) > 0);
    assert.equal(icons(after), icons(before));
    assert.ok(after.includes('"magnus-archives-qol-unofficial":{'), "flags scope untouched");
  });
});
