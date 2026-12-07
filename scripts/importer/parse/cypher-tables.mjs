/**
 * The three d100 roll tables of chapter 6: Random Cyphers (p107, a 3-column table of cyphers),
 * Learn From The Web: Skill (p109) and Librarian's Pupil: Action (p110). Each result is a range
 * of the die with a weight equal to the range size. Cypher results link to the cypher item by
 * its document UUID, so the cyphers pack must be registered before this parser runs.
 */
import {idFor} from "./docs.mjs";

const PACK = "cypher-tables";
const TABLES = [
  {
    name: "Random Cyphers",
    sourceId: "random-cyphers",
    page: 109,
    pageLabel: "107",
    sort: 100000,
    kind: "cypher"
  },
  {
    name: "Learn From The Web: Skill",
    sourceId: "learn-from-the-web",
    page: 111,
    pageLabel: "109",
    sort: 200000,
    kind: "text"
  },
  {
    name: "Librarian's Pupil: Action",
    sourceId: "librarians-pupil",
    page: 112,
    pageLabel: "110",
    sort: 300000,
    kind: "text"
  }
];

// A row starts with its die range: "01-15", "96-00", or a single "93" or "00". The name can
// come in the same part or a later one.
const ROW = /^(\d{2})(?:[\u2013-](\d{2}))?(?:\s+(\S.*))?$/;
const COLUMN_SLACK = 2; // points: parts this close to a column's left edge belong to it
const BUCKET_SLACK = 10; // points: range parts this close share one column
const COLUMN_WIDTH = 160; // points: a continuation part must sit within this width of its column

/** Range text -> [low, high]. "00" means 100 on a d100. */
function range(from, to) {
  const low = Number(from) === 0 ? 100 : Number(from);
  const high = to === undefined ? low : Number(to) === 0 ? 100 : Number(to);
  return [low, high];
}

/**
 * Reads the rows of a table from page lines, starting at the first "01" row and stopping after
 * the line that reaches 100. Layout parts (text split by gaps) keep columns apart: a name part
 * joins the range on its own line that sits just left of it, and a line without ranges continues
 * the last row of the column it sits in. Rows come back sorted by their die range.
 */
export function readRows(allLines) {
  const first = allLines.findIndex((line) => (line.parts ?? []).some((part) => /^(d00|01\b)/.test(part.text.trim())));
  const lines = first < 0 ? [] : allLines.slice(first);
  const rows = [];
  const buckets = []; // column left edges, each with the last row started in that column
  let seen100 = false;
  for (const line of lines) {
    const parts = line.parts ?? [{x: line.x, text: line.text}];
    const lineRanges = parts.filter((part) => ROW.test(part.text.trim()) && /^\d/.test(part.text.trim()));
    // Past the 100 row, the first line with no ranges ends the table.
    if (seen100 && !lineRanges.length) break;
    const lane = []; // [{x, row}] for ranges on this line
    for (const part of parts) {
      const text = part.text.trim();
      const match = text.match(ROW);
      if (match && /^\d/.test(text)) {
        const [low, high] = range(match[1], match[2]);
        if (high === 100) seen100 = true;
        const row = {range: [low, high], text: (match[3] ?? "").trim()};
        rows.push(row);
        lane.push({x: part.x, row});
        bucketFor(buckets, part.x).row = row;
        continue;
      }
      if (!text || /^d00$/.test(text)) continue;
      const here = lane.filter((l) => l.x <= part.x + COLUMN_SLACK).at(-1);
      if (here && part.x - here.x < COLUMN_WIDTH) {
        here.row.text = `${here.row.text} ${text}`.replace(/\s+/g, " ").trim();
        continue;
      }
      const edge = buckets.filter((b) => b.x <= part.x + COLUMN_SLACK).at(-1);
      if (edge?.row && part.x - edge.x < COLUMN_WIDTH) {
        edge.row.text = `${edge.row.text} ${text}`.replace(/\s+/g, " ").trim();
      }
    }
  }
  return rows.sort((a, b) => a.range[0] - b.range[0]);
}

/** The column bucket for an x: the nearby edge if there is one, else a new column. */
function bucketFor(buckets, x) {
  let bucket = buckets.find((b) => Math.abs(b.x - x) <= BUCKET_SLACK);
  if (!bucket) {
    bucket = {x, row: null};
    buckets.push(bucket);
  }
  return bucket;
}

/** Table names from the rows: strips "(instant)" tags and tidies spacing. */
export function rowName(text) {
  return text
    .replace(/\s*\(instant\)\s*/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** The table's own shape for one parsed table. */
async function tableDoc({name, sourceId, pageLabel, sort}, results) {
  return {
    _id: await idFor(`${PACK}|${name}`),
    name,
    img: "assets/magnus-archives/tape-recorder.webp",
    description: `<p>The Magnus Archives Roleplaying Game (2024), p${pageLabel}.</p>`,
    results,
    replacement: true,
    displayRoll: true,
    formula: "1d100",
    folder: null,
    sort,
    flags: {
      "magnus-archives-qol-unofficial": {
        source: {cypherImport: {sourceId, sourcePage: pageLabel}}
      }
    }
  };
}

/** One result doc, shaped like the YAML (range, weight, drawn, flags, type). */
async function resultDoc(table, index, row, extra) {
  const [low, high] = row.range;
  return {
    _id: await idFor(`${PACK}|${table.name}|${index}`),
    img: "assets/magnus-archives/tape-recorder.webp",
    range: [low, high],
    weight: high - low + 1,
    drawn: false,
    flags: {
      "magnus-archives-qol-unofficial": {
        source: {cypherImport: {sourceTableId: table.sourceId, sourceResultIndex: index}}
      }
    },
    ...extra
  };
}

/**
 * Parses the three tables. `registry` must already hold the cyphers pack. Returns {folders, docs}.
 * Cypher results that name no parsed cypher keep their name and get no documentUuid.
 */
export async function parseCypherTables(corpus, registry) {
  const docs = [];
  const missing = [];
  for (const table of TABLES) {
    const lines = await corpus.page("core", table.page, "geometric");
    const rows = readRows(lines);
    const results = [];
    for (const [index, row] of rows.entries()) {
      if (table.kind === "cypher") {
        const name = rowName(row.text);
        const entry = registry.find("cyphers", name);
        if (!entry) missing.push(name);
        const uuid = entry ? registry.uuid(entry, "").match(/@UUID\[([^\]]+)\]/)[1] : undefined;
        results.push(
          await resultDoc(table, index, row, {
            type: "document",
            name: entry ? entry.name : name,
            ...(uuid ? {documentUuid: uuid} : {})
          })
        );
      } else {
        results.push(await resultDoc(table, index, row, {type: "text", description: rowName(row.text)}));
      }
    }
    docs.push(await tableDoc(table, results));
    await registry.add(PACK, table.name, "RollTable");
  }
  if (missing.length) console.warn(`cypher-tables: no cypher for ${missing.join(", ")}`);
  return {folders: [], docs};
}
