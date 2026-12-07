/**
 * The PDF import reads the three books and produces the documents that yml_source/ describes
 * (the expected output). Wording in the YAML is curated, so text is compared by overlap, while
 * names, types and stats must match exactly. Needs the PDFs and yml_source/ locally.
 */
import assert from "node:assert/strict";
import {existsSync} from "node:fs";
import path from "node:path";
import {before, describe, it} from "node:test";
import {Corpus} from "../scripts/importer/parse/corpus.mjs";
import {parseMagnusArchives} from "../scripts/importer/parse/index.mjs";
import {compareDocs, docText, summarize} from "./lib/compare.mjs";
import {ROOT, loadBooks, readPackSource} from "./lib/node.mjs";

/** Packs the parsers cover so far. Other packs are not checked until their parser lands. */
const PARSED_PACKS = [
  "skills",
  "descriptors",
  "cyphers",
  "equipment",
  "weapons-and-armors",
  "types",
  "type-abilities",
  "cypher-tables",
  "artefacts",
  "npcs",
  "foci",
  "focus-abilities",
  "example-characters"
];
/** Documents in the YAML that no parser reads yet, listed so the gap stays visible. */
const KNOWN_GAPS = {
  // Described in the rulebook text, not in a price table.
  "weapons-and-armors": ["Body armor", "Improvised weapon", "Unarmed strike"]
};

describe("PDF import", () => {
  let packs;

  before(async () => {
    const {pdfs} = await loadBooks();
    packs = await parseMagnusArchives(new Corpus(pdfs));
  });

  it("writes no encrypted content", () => {
    assert.equal(existsSync(path.join(ROOT, "data", "content.bin")), false, "data/content.bin must not exist");
  });

  for (const name of PARSED_PACKS) {
    it(`${name}: same documents, types and stats as the YAML`, async () => {
      const {docs: expected} = await readPackSource(name);
      const rows = compareDocs(packs[name].docs, expected);
      const summary = summarize(rows);
      console.log(`${name}: ${JSON.stringify(summary)}`);
      const gaps = KNOWN_GAPS[name] ?? [];
      assert.deepEqual(
        summary.missing.filter((n) => !gaps.includes(n)),
        [],
        "documents in YAML not parsed"
      );
      // The YAML holds one example character. The other sheets are parsed but have no expected output yet.
      if (name !== "example-characters") assert.deepEqual(summary.extra, [], "documents parsed but not in YAML");
      assert.equal(summary.typeMismatch, 0, "type mismatch");
      assert.equal(summary.basicMismatch, 0, "basic stats mismatch");
    });

    it(`${name}: text overlaps the YAML`, async () => {
      const {docs: expected} = await readPackSource(name);
      const byName = new Map(expected.map((doc) => [doc.name.toLowerCase(), doc]));
      let total = 0;
      let count = 0;
      for (const doc of packs[name].docs) {
        const exp = byName.get(doc.name.toLowerCase());
        if (!exp) continue;
        total += compareDocs([doc], [exp])[0].overlap;
        count++;
      }
      const average = total / count;
      console.log(`${name}: average word overlap ${average.toFixed(3)} over ${count} documents`);
      // NPC descriptions are curated in the YAML (first sentences of the book's flavor text), so their floor is lower.
      const floor = name === "npcs" ? 0.4 : 0.45;
      assert.ok(average >= floor, `${name} average overlap ${average.toFixed(3)} is too low`);
    });
  }

  it("the only weapons missing are the known gaps", async () => {
    const {docs: expected} = await readPackSource("weapons-and-armors");
    const rows = compareDocs(packs["weapons-and-armors"].docs, expected);
    assert.deepEqual(
      rows
        .filter((r) => r.status === "missing")
        .map((r) => r.name)
        .sort(),
      [...KNOWN_GAPS["weapons-and-armors"]].sort()
    );
  });

  it("every @UUID link points at a parsed document", () => {
    const ids = new Set();
    for (const pack of Object.values(packs)) for (const doc of pack.docs) ids.add(doc._id);
    for (const pack of Object.values(packs)) {
      for (const doc of pack.docs) {
        for (const [, id] of docText(doc).matchAll(/\.Item\.([A-Za-z0-9]+)\]/g)) {
          assert.ok(ids.has(id), `${doc.name} links to unknown id ${id}`);
        }
      }
    }
  });
});
