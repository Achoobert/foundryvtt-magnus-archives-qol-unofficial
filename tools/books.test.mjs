/**
 * Matching PDFs to books.json, and the optional Face Your Fears book. No PDFs needed.
 */
import assert from "node:assert/strict";
import {describe, it} from "node:test";
import {matchBooks} from "../scripts/importer/match-books.mjs";
import {parseFaceYourFears} from "../scripts/importer/parse/face-your-fears.mjs";
import {BOOKS_PATH, readJson} from "./lib/node.mjs";

const pdf = (numPages) => ({numPages});

const BOOKS = [
  {id: "core", label: "Core", numPages: 386},
  {id: "players-guide", label: "Player's Guide", numPages: 50},
  {id: "extra", label: "Extra", numPages: null, optional: true, fileHint: "Extra_Book"}
];

describe("matchBooks", () => {
  it("matches by page count whatever the slot, and skips a missing optional book", () => {
    const core = {pdf: pdf(386), name: "a.pdf", slot: "players-guide"};
    const guide = {pdf: pdf(50), name: "b.pdf", slot: "core"};
    const {matched, missing, skipped} = matchBooks(BOOKS, [core, guide]);
    assert.equal(matched.core, core);
    assert.equal(matched["players-guide"], guide);
    assert.deepEqual(missing, []);
    assert.deepEqual(
      skipped.map((b) => b.id),
      ["extra"]
    );
  });

  it("names every missing required book", () => {
    const {missing} = matchBooks(BOOKS, [{pdf: pdf(50)}]);
    assert.deepEqual(
      missing.map((b) => b.id),
      ["core"]
    );
  });

  it("finds a book with no page count by its slot, then by file name", () => {
    const bySlot = {pdf: pdf(99), name: "whatever.pdf", slot: "extra"};
    assert.equal(matchBooks(BOOKS, [bySlot]).matched.extra, bySlot);
    const byName = {pdf: pdf(99), name: "The_Extra_Book-2026.pdf", slot: null};
    assert.equal(matchBooks(BOOKS, [byName]).matched.extra, byName);
    assert.equal(matchBooks(BOOKS, [{pdf: pdf(99), name: "other.pdf"}]).matched.extra, undefined);
  });

  it("never takes a known book for one with no page count", () => {
    const core = {pdf: pdf(386), name: "core.pdf", slot: "extra"};
    const {matched} = matchBooks(BOOKS, [core]);
    assert.equal(matched.core, core);
    assert.equal(matched.extra, undefined);
  });
});

describe("books.json", () => {
  it("lists Face Your Fears as optional", async () => {
    const fyf = (await readJson(BOOKS_PATH)).find((b) => b.id === "face-your-fears");
    assert.ok(fyf, "face-your-fears entry");
    assert.equal(fyf.optional, true);
  });

  it("every required book has a page count", async () => {
    for (const book of await readJson(BOOKS_PATH)) {
      if (!book.optional) assert.equal(typeof book.numPages, "number", book.id);
    }
  });
});

describe("parseFaceYourFears", () => {
  it("returns null without its PDF", async () => {
    assert.equal(await parseFaceYourFears({pdfs: {}}), null);
  });

  it("drops its own content on a parse failure instead of throwing", async () => {
    const broken = {
      getPage: async () => {
        throw new Error("bad page");
      }
    };
    const corpus = {
      pdfs: {"face-your-fears": broken},
      lines: async () => {
        throw new Error("bad page");
      }
    };
    const out = await parseFaceYourFears(corpus);
    assert.deepEqual(out, {npcs: {folders: [], docs: []}, artefacts: {folders: [], docs: []}});
  });
});
