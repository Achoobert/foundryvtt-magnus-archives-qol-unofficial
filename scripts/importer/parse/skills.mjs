/**
 * Skills (chapter 2, PDF pages 18-19). Each skill is "Name: description" in the skill
 * descriptions. The page is read in content-stream order because its sidebars wrap around the
 * body text. The three defense tasks have no book text; their wording is the module's own.
 */
import {cypherItem} from "./system.mjs";
import {idFor, escapeHtml, joinLines} from "./docs.mjs";

export const SKILL_PAGES = [18, 20];
/** Skills in the skill list (p18). The list is read from the PDF; this count only checks the read. */
export const SKILL_COUNT = 47;
// A skill list name: a capital, then lower case words. No colon, so it never matches a description.
const SKILL_NAME = /^[A-Z][a-z]+(?: [a-z]+)*$/;
// Points below the "SKILL LIST" heading that the 12-row columns reach (about 170 pt on p18).
const SKILL_LIST_DEPTH = 200;
const LABEL = /^([A-Z][A-Za-z' .-]{1,30}):\s*(.*)$/;
const NOT_SKILLS = new Set(["OPTION", "Suggested Second Skill", "Suggested Inability", "Skill", "Fit", "Effort"]);

/** Module-authored defense tasks, shared by the skill list. */
export const DEFENSE_SKILLS = [
  {
    name: "Intellect defense",
    description:
      "You are practiced at holding your nerve against fear, deceit, and anything that reaches for your mind."
  },
  {
    name: "Might defense",
    description: "You are practiced at shrugging off what would batter, poison, or exhaust a less hardy person."
  },
  {
    name: "Speed defense",
    description:
      "You are practiced at dodging what comes at you, whether a swung fist, a thrown object, or a collapsing floor."
  }
];

/**
 * The skill names of the skill list (p18), in the order printed. The list sits under the
 * "SKILL LIST" heading, one name per line, and ends at the first line that is not a name or sits
 * far below the heading (the page's sidebar text follows the list in stream order).
 */
export async function readSkillNames(corpus, book) {
  const lines = await corpus.page(book, SKILL_PAGES[0], "stream");
  const start = lines.findIndex((line) => line.text === "SKILL LIST");
  if (start < 0) throw new Error(`"SKILL LIST" heading not found on page ${SKILL_PAGES[0]}.`);
  const headingY = lines[start].y;
  const names = [];
  for (const line of lines.slice(start + 1)) {
    if (!SKILL_NAME.test(line.text) || headingY - line.y > SKILL_LIST_DEPTH) break;
    names.push(line.text);
  }
  if (names.length !== SKILL_COUNT) {
    throw new Error(`Expected ${SKILL_COUNT} skills in the skill list, found ${names.length}: ${names.join(", ")}`);
  }
  return names;
}

/** The skill list table (p18) reads as lines of skill names; it is not description text. */
export function isSkillTable(text, names) {
  if (text === "SKILL LIST" || names.includes(text)) return true;
  return names.filter((name) => text.includes(name)).length >= 2;
}

/** Splits the stream lines into [{name, text}] for each "Name: description" block of a listed skill. */
export function parseSkillBlocks(lines, names) {
  const blocks = [];
  for (const line of lines) {
    if (isSkillTable(line.text, names)) continue;
    const match = line.text.match(LABEL);
    if (match && names.includes(match[1]) && !NOT_SKILLS.has(match[1])) {
      blocks.push({name: match[1].trim(), parts: [match[2]]});
    } else if (blocks.length) {
      blocks.at(-1).parts.push(line.text);
    }
  }
  return blocks.map(({name, parts}) => ({name, text: joinLines(parts.map((text) => ({text})))}));
}

/** The item for one skill, shaped like the other cyphersystem items in the packs. */
export async function skillItem(name, description, sort) {
  return cypherItem({
    id: await idFor(`skills|${name}`),
    name,
    type: "skill",
    description: `<p>${escapeHtml(description)}</p>`,
    sort,
    basic: {rating: "Trained"},
    settings: {general: {sorting: "Skill", initiative: false, unmaskedForm: "Mask"}}
  });
}

export async function parseSkills(corpus, book) {
  // Page 18 has margin sidebars (x < 80) that the body text wraps around; they are not descriptions.
  const first = (await corpus.lines(book, SKILL_PAGES[0], SKILL_PAGES[0], "stream")).filter((line) => line.x >= 80);
  const rest = await corpus.lines(book, SKILL_PAGES[0] + 1, SKILL_PAGES[1], "stream");
  const lines = [...first, ...rest];
  const names = await readSkillNames(corpus, book);
  const found = parseSkillBlocks(lines, names);
  const missing = names.filter((name) => !found.some((f) => f.name === name));
  if (missing.length) throw new Error(`Skill descriptions not found in the PDF: ${missing.join(", ")}`);
  const docs = [];
  let sort = 0;
  for (const {name, text} of found) {
    docs.push(await skillItem(name, text, (sort += 1000)));
  }
  for (const {name, description} of DEFENSE_SKILLS) {
    docs.push(await skillItem(name, description, (sort += 1000)));
  }
  return docs;
}
