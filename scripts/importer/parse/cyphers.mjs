/**
 * Cyphers (chapter 6, PDF pages 109-115). Each cypher has a capitalized name, an optional
 * "(INSTANT)" tag, a "Level:" line, then its text. Entries are in alphabetical order, which is
 * the cypher table order the yml uses for sourceOrder.
 */
import {cypherItem} from "./system.mjs";
import {idFor, escapeHtml, joinLines} from "./docs.mjs";
import {sectionsBy, titleCase} from "./sections.mjs";

export const CYPHER_PAGES = [109, 115];
const NOT_CYPHERS = /^(CYPHERS?|CYPHER (LIST|TABLE)|CHAPTER \d+|CYPHER TABLE)$/;
const HEADING = /^([A-Z][A-Z'’!?.\- ]*[A-Z!?.])(?: \((INSTANT)\))?$/i;
const LEVEL = /^Level:\s*(.+)$/;

/** Heading line -> {name, instant}, or null. Headings are capitals in the book. */
export function cypherHeading(text) {
  const match = text.match(HEADING);
  if (!match || NOT_CYPHERS.test(match[1]) || match[1] !== match[1].toUpperCase()) return null;
  return {name: titleCase(match[1]), instant: Boolean(match[2])};
}

/** Lines of one cypher -> {level, body}. */
export function parseCypherBody(lines) {
  const levelAt = lines.findIndex((line) => LEVEL.test(line.text));
  if (levelAt < 0) return null;
  const level = lines[levelAt].text.match(LEVEL)[1].trim();
  const body = joinLines(lines.slice(levelAt + 1));
  return {level, body};
}

/** Name -> sourceId, the slug the yml uses ("Body Builder" -> "body-builder"). */
export const slug = (name) =>
  name
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

export async function parseCyphers(corpus, book) {
  const lines = await corpus.lines(book, CYPHER_PAGES[0], CYPHER_PAGES[1], "stream");
  const sections = sectionsBy(lines, cypherHeading);
  const docs = [];
  for (const [index, section] of sections.entries()) {
    const parsed = parseCypherBody(section.lines);
    if (!parsed) continue;
    const {level, body} = parsed;
    const head = section.instant
      ? `<p><strong>Level:</strong> ${escapeHtml(level)} · <strong>Instant.</strong></p>`
      : `<p><strong>Level:</strong> ${escapeHtml(level)}</p>`;
    const order = index + 1;
    docs.push(
      cypherItem({
        id: await idFor(`cyphers|${section.name}`),
        name: section.name,
        type: "cypher",
        description: `${head}<p>${escapeHtml(body)}</p>`,
        sort: order * 100000,
        basic: {level, type: [0, 0], identified: true},
        settings: {general: {nameUnidentified: ""}},
        flags: {
          "magnus-archives-qol-unofficial": {
            source: {
              cypherImport: {
                sourceId: slug(section.name),
                sourceOrder: order,
                levelFormula: level,
                instant: section.instant,
                category: "standard",
                sourcePower: null,
                nonstandard: false,
                reviewStatus: "verified",
                reviewNote: ""
              }
            }
          }
        }
      })
    );
  }
  return docs;
}
