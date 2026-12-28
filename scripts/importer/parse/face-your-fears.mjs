/**
 * Face Your Fears, the GM supplement: new monsters, NPCs (The Candlemaker and others) and
 * artefacts. Optional: it only runs when the GM gave its PDF (books.json "face-your-fears").
 * Its content goes into the existing npcs and artefacts packs, under a "Face Your Fears" folder.
 *
 * BEST GUESS. This was written without the book in hand. It reuses the core rulebook parsers and
 * assumes the supplement is laid out like the core book's chapters 12 and 13. Every number below
 * is a placeholder. Search for TODO(FYF) to find what someone holding the PDF has to check.
 *
 * TODO(FYF): set "numPages" in books.json to the real page count. Until then the PDF is found by
 *   the dialog slot it was picked in, or by "Face_Your_Fears" in its file name.
 * TODO(FYF): the book may hold more than monsters and artefacts (new cyphers, foci, descriptors,
 *   GM tools, tables?). Once the table of contents is known, add sources/parsers for those packs.
 * TODO(FYF): add yml_source expectations and images.json art entries so `pnpm test:unit` checks
 *   this import the same way it checks the core books.
 */
import {MODULE_ID} from "../../constants.mjs";
import {parseArtefacts} from "./artefacts.mjs";
import {Registry} from "./docs.mjs";
import {parseNpcs} from "./npcs.mjs";

export const FYF_BOOK = "face-your-fears";
export const FYF_TITLE = "Face Your Fears";

/** See CORE_NPC_SOURCE in npcs.mjs for what each field means. */
export const FYF_NPC_SOURCE = {
  book: FYF_BOOK,
  title: FYF_TITLE,
  // TODO(FYF): page range is a guess. Use PDF page indexes (1-based), not printed page numbers.
  //   Check that it covers every stat block and nothing else (the parser reads each page as one).
  pages: [10, 80],
  // TODO(FYF): the core book has Animals/People tables; set a PDF page here if this book does too.
  tablePage: null,
  // TODO(FYF): printed page = PDF page - pageOffset. Unknown for this book (the core book's is 2).
  //   Only used for the "Face Your Fears, pN" citation, so a wrong value is cosmetic.
  pageOffset: 2,
  // TODO(FYF): assumes core stat-block layout: an ALL CAPS name and an "N (M)" level line at the
  //   top of a page, then "Related Entity:", "Health:", "Damage Inflicted:"... labels, fiction in a
  //   monospace font (dropped), and "Name: level N" sidebars. If the book differs, splitBlocks()
  //   and parseBody() in npcs.mjs need a variant. Named NPCs (The Candlemaker) may use another
  //   format from monsters: check they are picked up at all.
  rootFolder: FYF_TITLE
};

/** See CORE_ARTEFACT_SOURCE in artefacts.mjs for what each field means. */
export const FYF_ARTEFACT_SOURCE = {
  book: FYF_BOOK,
  // TODO(FYF): page range is a guess (PDF page indexes, 1-based). Set to null if no artefacts.
  artefactPages: [81, 100],
  // TODO(FYF): Leitner-style books section, if any. null skips it.
  bookPages: null,
  // TODO(FYF): assumes core entry layout: a capitalized name, then "Level:", "Related Entity:",
  //   "Stress:", "Description:" and "Fear:" lines, body text indented 9pt from its label (INDENT
  //   in artefacts.mjs). A different indent drops every body line; check NOT_NAMES for this
  //   book's section titles too.
  rootFolder: FYF_TITLE
};

/**
 * Parses Face Your Fears into {npcs, artefacts}, each {folders, docs}. Returns null when its PDF
 * was not given. A failure only drops this book's content, with a warning: it never stops the
 * core import, since these parsers are unchecked against the real book.
 *
 * The parsers get their own registry: they register by the core id scheme, which is not the id
 * this book's docs get. parseMagnusArchives registers the docs it keeps under their real ids.
 */
export async function parseFaceYourFears(corpus) {
  if (!corpus.pdfs[FYF_BOOK]) return null;
  const registry = new Registry(MODULE_ID);
  const out = {npcs: {folders: [], docs: []}, artefacts: {folders: [], docs: []}};
  const tryParse = async (pack, parse) => {
    try {
      out[pack] = await parse();
    } catch (err) {
      console.warn(`${FYF_TITLE} ${pack} were not imported: ${err.message}`);
    }
  };
  // Artefacts first, as in the core order (npcs do not link to them yet, but keep it the same).
  await tryParse("artefacts", () => parseArtefacts(corpus, registry, FYF_ARTEFACT_SOURCE));
  await tryParse("npcs", () => parseNpcs(corpus, registry, FYF_NPC_SOURCE));
  return out;
}
