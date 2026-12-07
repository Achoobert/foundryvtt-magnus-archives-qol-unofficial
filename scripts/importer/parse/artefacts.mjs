/**
 * Artefacts and books (chapter 13, PDF pages 253-286). Each entry is a capitalized name, then
 * labelled lines: "Level:", "Related Entity:", "Stress:", "Description:" (the label is dropped in
 * the book, so the text starts the paragraph), and "Fear:". Artefacts come first (pages 253-267),
 * books after (pages 269-286). Each entry is a Cypher System item of type "artifact".
 *
 * Stream order keeps each entry's labelled lines together, but sidebars and quotes sit between
 * them. Body lines are kept only when they sit at the indent of a label column (see INDENT), which
 * drops the quotes and sidebars that are set a little further left.
 */
import {cypherItem} from "./system.mjs";
import {idFor, escapeHtml, joinLines} from "./docs.mjs";
import {titleCase} from "./sections.mjs";

export const ARTEFACT_PAGES = [253, 267];
export const BOOK_PAGES = [269, 286];
const ARTEFACT_IMG = "assets/magnus-archives/artefact.webp";
const BOOK_IMG = "assets/magnus-archives/book.webp";

const LEVEL = /^Level:\s*(\d[\dd +]*)$/;
const LABEL = /^(Related Entity|Stress|Description|Fear):\s*(.*)$/;
// Section titles and sidebar heads that are capitalized but are not entry names.
const NOT_NAMES =
  /^(A SELECTION OF|MAKING YOUR OWN|FINDING, IDENTIFYING|HOW ARTEFACT|DESTROYING|INTERACTING WITH|UNPLEASANT|LEITNERS|ARTEFACTS|BOOKS|THE MAGNUS ARCHIVES|CHAPTER|RUNNING THE GAME|THE GM)/;
// Body text sits this far right of its label's x (the book indents continuation lines). Quotes
// sit about 2 points left of that, so an exact offset keeps the narrative sidebars out.
const INDENT = 9;
const INDENT_TOLERANCE = 0.6;

/** A capitalized line that can head an entry. */
export function entryHeading(text) {
  if (text.length > 60 || text !== text.toUpperCase()) return false;
  if (!/^[A-Z][A-Z’'.:,!?\- ]*[A-Z.!?]$/.test(text)) return false;
  return !NOT_NAMES.test(text);
}

/** Capitalized name -> the book's spelling ("SYRINGE OF DR SNOW" -> "Syringe of Dr. Snow"). */
export function entryName(text) {
  return titleCase(text)
    .replace(/\b(Dr|Mr)\b/g, "$1.")
    .replace(/\bDig\b/g, "DIG");
}

/** Stream lines -> entries [{name, level, fields}], keeping only each entry's own text. */
export function entriesIn(lines) {
  // Label x positions across the range: each column of the book starts with one.
  const columns = new Set(lines.filter((line) => LABEL.test(line.text)).map((line) => line.x));
  const isBody = (x) => [...columns].some((c) => Math.abs(x - c - INDENT) < INDENT_TOLERANCE);
  const entries = [];
  let heading = null;
  let headingOpen = false;
  let current = null;
  let field = null;
  for (const line of lines) {
    const text = line.text;
    const level = text.match(LEVEL);
    if (level) {
      current = {name: heading, level: level[1].replace(/\s+/g, ""), fields: {}};
      entries.push(current);
      heading = null;
      headingOpen = false;
      field = null;
      continue;
    }
    // Section titles sit inside an entry's column flow, so they neither end nor start an entry.
    if (NOT_NAMES.test(text)) continue;
    if (entryHeading(text)) {
      // A name can wrap onto a second capitalized line.
      heading = headingOpen && heading ? `${heading} ${text}` : text;
      headingOpen = true;
      current = null;
      field = null;
      continue;
    }
    headingOpen = false;
    if (!current) continue;
    const label = text.match(LABEL);
    if (label) {
      field = label[1];
      current.fields[field] = [label[2]];
      continue;
    }
    if (field && isBody(line.x)) current.fields[field].push(text);
  }
  return entries;
}

/** One entry's lines -> the description HTML the YAML uses. */
export function entryHtml(entry) {
  const join = (texts = []) => joinLines(texts.map((text) => ({text})));
  const level = entry.level;
  const related = join(entry.fields["Related Entity"]);
  const stress = join(entry.fields.Stress);
  const body = join(entry.fields.Description);
  const fear = join(entry.fields.Fear);
  return [
    `<p><strong>Level:</strong> ${escapeHtml(level)}</p>`,
    `<p><strong>Related Entity:</strong> ${escapeHtml(related)}</p>`,
    `<p><strong>Stress:</strong> ${escapeHtml(stress)}</p>`,
    `<p>${escapeHtml(body)}</p>`,
    `<p><strong>Fear:</strong> ${escapeHtml(fear)}</p>`
  ].join("");
}

/**
 * Parses artefacts and books. Registers each doc in the "artefacts" pack so later parsers can
 * link to it. Returns {folders, docs}, shaped like the YAML pack source.
 */
export async function parseArtefacts(corpus, registry) {
  const pack = "artefacts";
  const artefactLines = await corpus.lines("core", ARTEFACT_PAGES[0], ARTEFACT_PAGES[1], "stream");
  const bookLines = await corpus.lines("core", BOOK_PAGES[0], BOOK_PAGES[1], "stream");
  const folders = [await folder("Artefacts", 100000), await folder("Books", 200000)];
  const groups = [
    {entries: entriesIn(artefactLines), folder: folders[0]._id, img: ARTEFACT_IMG},
    {entries: entriesIn(bookLines), folder: folders[1]._id, img: BOOK_IMG}
  ];
  const docs = [];
  for (const group of groups) {
    const entries = group.entries.filter((entry) => entry.name && entry.fields["Related Entity"]);
    for (const entry of entries) {
      const name = entryName(entry.name);
      const doc = cypherItem({
        id: await idFor(`${pack}|${name}`),
        name,
        type: "artifact",
        description: entryHtml(entry),
        sort: (docs.length + 1) * 100,
        basic: {level: entry.level, depletion: "", identified: true},
        settings: {general: {nameUnidentified: ""}}
      });
      doc.img = group.img;
      doc.folder = group.folder;
      docs.push(doc);
      await registry.add(pack, name, "Item");
    }
  }
  return {folders, docs};
}

async function folder(name, sort) {
  return {
    _id: await idFor(`artefacts|${name}`),
    name,
    type: "Item",
    folder: null,
    color: null,
    sorting: "a",
    description: "",
    sort,
    flags: {}
  };
}
