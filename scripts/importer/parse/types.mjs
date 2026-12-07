/**
 * Character types (chapter 3, PDF pages 30-58). Each type has a starting Pool table, a tier
 * section per tier (First to Sixth) with labelled features and the abilities defined in that
 * tier. The type page is a journal entry that links the abilities of each tier. Each ability is
 * an Item in its type and tier folder.
 *
 * Abilities repeat across types and tiers, so each one is registered under a key of
 * type|tier|name. The type page links it by the same key. The page is read in stream order
 * and joined into one flat string per tier, because sidebars and the three-column layout split
 * ability text across lines.
 */
import {streamLines} from "../pdf/layout.mjs";
import {cypherItem, rollButton} from "./system.mjs";
import {readSkillNames} from "./skills.mjs";
import {idFor, escapeHtml, journalDoc} from "./docs.mjs";

const BOOK = "core";
const PAGES = [29, 60];
const TYPES = ["Investigator", "Protector", "Elocutionist", "Occultist"];
const TIERS = ["First", "Second", "Third", "Fourth", "Fifth", "Sixth"];
const EM = String.fromCharCode(0x2014);
const RQ = String.fromCharCode(0x201d);
const ELLIPSIS = "…";
const CONNECTOR = "(?:of|the|for|in|with|to|a|and|or|on|at|from|up)";
const WORD = `(?:[A-Z][\\w'’\\-]*|${ELLIPSIS}|${CONNECTOR})`;
// A label or ability name, then an optional cost in parentheses, then a colon.
// Costs read "(1 Intellect point)", "(1+ Speed points)", "(1 Might or 1 Speed point)" and "(3 Intellect points and 3 Stress)".
const HEAD = new RegExp(
  `(?:^|\\s)(${WORD}(?: ${WORD})*)` + "(?: \\((\\d+)\\+? (Intellect|Might|Speed)([^()]*)\\))?: ",
  "g"
);
// First page of each type's section (its intro text starts there).
const INTRO_PAGE = {Investigator: 30, Protector: 38, Elocutionist: 45, Occultist: 53};
// The label of the ability choice line; the paragraph may open with a sentence before "Choose two".
const CHOICE = /(\w+ Abilities): (?=[\s\S]{0,1200}?Choose two)/;

/** Raw stream lines for the chapter, keeping numbers (the Corpus helper drops lone numbers). */
async function chapterLines(corpus) {
  const pdf = corpus.pdfs[BOOK];
  if (!pdf) throw new Error(`No PDF for book "${BOOK}".`);
  const out = [];
  for (let p = PAGES[0]; p <= PAGES[1]; p++) {
    const page = await pdf.getPage(p);
    const {height} = page.getViewport({scale: 1});
    const lines = streamLines(await page.getTextContent());
    for (const line of lines) {
      if (line.y > height - 60 || line.y < 45) continue;
      if (line.x >= 440 && !/^\d+$/.test(line.text)) continue; // margin sidebars; keeps stat table values
      out.push({...line, page: p});
    }
  }
  return out;
}

/**
 * Drops quote attributions, "Title, page N" captions, and a sidebar heading that repeats the type
 * name (its block runs to the caption line that ends it).
 */
function dropSidebars(lines, type) {
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const text = lines[i].text;
    if (text === type.toUpperCase()) {
      const end = lines.slice(i, i + 25).findIndex((l) => /, page \d+$/.test(l.text));
      if (end > 0) i += end;
      continue;
    }
    if (/^\W?MAG \d+/.test(text)) {
      if (lines[i + 1] && lines[i + 1].text.endsWith(RQ)) i++;
      continue;
    }
    if (/, page \d+$/.test(text) || /The Magnus$/.test(text)) continue;
    if (/^EXAMPLE [A-Z ]+$/.test(text)) continue; // sidebar heading inside a tier
    out.push(lines[i]);
  }
  return out;
}

/** Starting Pools from the stat table: the value on the same baseline as each stat label. */
function parsePools(lines, type) {
  const at = lines.findIndex((l) => l.text === `${type.toUpperCase()} STAT POOLS`);
  if (at < 0) throw new Error(`No stat pool table for ${type}.`);
  const window = lines.slice(at, at + 25);
  const pools = {};
  for (const stat of ["Might", "Speed", "Intellect"]) {
    const label = window.find((l) => l.text === stat);
    const value = label && window.find((l) => /^\d+$/.test(l.text) && Math.abs(l.y - label.y) <= 2);
    if (!value) throw new Error(`No starting ${stat} Pool for ${type}.`);
    pools[stat] = Number(value.text);
  }
  return pools;
}

/** The intro (from the type's first page to its stat table) and the rest of the chapter from the table on. */
function typeRegion(lines, type) {
  const start = lines.findIndex((l) => l.text === `${type.toUpperCase()} STAT POOLS`);
  const first = lines.findIndex((l) => l.page === INTRO_PAGE[type]);
  return {intro: lines.slice(first, start), body: lines.slice(start)};
}

/** Intro paragraphs of a type: the lines before its role labels, body text only. */
function introText(intro) {
  const cut = intro.findIndex((l) => /^(Individual|Group|Societal|Advanced|Supernatural) [^:]*:/.test(l.text));
  const body = (cut < 0 ? intro : intro.slice(0, cut)).filter(
    (l) => l.x >= 100 && l.x < 440 && l.text.length > 2 && !/^[A-Z ]+$/.test(l.text)
  );
  return joinParts(body);
}

function joinParts(lines) {
  return lines
    .map((l) => l.text.trim())
    .reduce((acc, t) => (acc && !acc.endsWith(EM) ? `${acc} ${t}` : `${acc}${t}`), "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Where each "Label:" or ability head starts in a flat tier string. */
function heads(text) {
  return [...text.matchAll(HEAD)].map((m) => {
    const cost = m[2] ? Number.parseInt(m[2], 10) : null;
    return {
      start: m.index + m[0].indexOf(m[1]),
      end: m.index + m[0].length,
      name: m[1].trim(),
      cost,
      costText: m[2] ? `${m[2]} ${m[3]}${m[4]}`.trim() : null,
      // "1 Might or 1 Speed point" is paid from either Pool, so it reads as the generic Pool.
      pool: m[3] ? (/ or /.test(m[4]) ? "Pool" : m[3]) : null
    };
  });
}

/**
 * One tier's flat text -> {features: [{label, text}], choiceLabel, abilities: [{name, cost, pool, costText, text}]}.
 * Labels before the "... Abilities: Choose" line are type features. After it come the abilities.
 */
function parseTier(flat) {
  const choice = flat.match(CHOICE);
  const featureEnd = choice ? choice.index : 0;
  const all = heads(flat);
  const features = [];
  const featureHeads = all.filter((h) => h.end <= featureEnd + 1 && !h.pool);
  for (let i = 0; i < featureHeads.length; i++) {
    const h = featureHeads[i];
    const next = featureHeads[i + 1]?.start ?? featureEnd;
    features.push({label: h.name, text: flat.slice(h.end, next).trim()});
  }
  const abilityHeads = all.filter((h) => !choice || h.start >= featureEnd + (choice[0].length ?? 0));
  const abilities = [];
  for (let i = 0; i < abilityHeads.length; i++) {
    const h = abilityHeads[i];
    if (h.name.endsWith(" Abilities") || /^Choose /.test(h.name)) continue;
    const next = abilityHeads[i + 1]?.start ?? flat.length;
    abilities.push({
      name: h.name.split(ELLIPSIS).join(". . ."),
      cost: h.cost ?? 0,
      pool: h.pool ?? "Pool",
      costText: h.costText,
      text: flat.slice(h.end, next).split("\u2022")[0].split("A few examples")[0].trim()
    });
  }
  return {features, choiceLabel: choice ? choice[1] : null, abilities};
}

/** Splits the body region into the tier sections for one type. A section ends at an example box or a heading of another type. */
function tierSections(body, type) {
  const own = new RegExp(`^(FIRST|SECOND|THIRD|FOURTH|FIFTH|SIXTH)-TIER ${type.toUpperCase()}$`);
  const sections = [];
  let current = null;
  for (const line of body) {
    const heading = line.text.match(own);
    if (heading) {
      const tier = heading[1][0] + heading[1].slice(1).toLowerCase();
      current = {tier, lines: []};
      sections.push(current);
      continue;
    }
    if (!current) continue;
    if (/EXAMPLE$/.test(line.text) || /^CHAPTER \d+$/.test(line.text) || /-TIER [A-Z]+$/.test(line.text)) {
      current = null;
      continue;
    }
    current.lines.push(line);
  }
  return sections.map((s) => ({
    tier: s.tier,
    flat: joinParts(dropSidebars(s.lines, type)).replace(/\. \. \./g, ELLIPSIS)
  }));
}

/** Escapes text and links any skill names found in it, with the skills pack registry. */
function linkSkills(text, registry, skillNames) {
  const escaped = escapeHtml(text);
  const names = [...skillNames].sort((a, b) => b.length - a.length);
  const re = new RegExp(`\\b(${names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\b`, "gi");
  return escaped.replace(re, (match) => {
    const entry = registry.find("skills", match);
    return entry ? registry.uuid(entry, match) : match;
  });
}

const ordinalTier = (tier) => `${tier}-Tier`;

/**
 * @param {import("./corpus.mjs").Corpus} corpus
 * @param {import("./docs.mjs").Registry} registry
 * @returns {Promise<{types: {folders: object[], docs: object[]}, "type-abilities": {folders: object[], docs: object[]}}>}
 */
export async function parseTypes(corpus, registry) {
  const skillNames = await readSkillNames(corpus, BOOK);
  const lines = await chapterLines(corpus);
  const abilityDocs = [];
  const abilityFolders = [];
  const typeDocs = [];
  const typeFolders = [];
  const parsed = {};

  // Pass 1: parse every type's tiers, register abilities (so type pages can link them).
  for (const [typeIndex, type] of TYPES.entries()) {
    const {intro, body} = typeRegion(lines, type);
    const pools = parsePools(body, type);
    const sections = tierSections(dropSidebars(body, type), type);
    const tiers = sections.map((s) => ({tier: s.tier, ...parseTier(s.flat)}));
    parsed[type] = {intro: introText(intro), pools, tiers};

    const typeFolderId = await idFor(`type-abilities|folder|${type}`);
    typeFolders.push(folder(typeFolderId, null, type, (typeIndex + 1) * 100000));
    for (const [tierIndex, t] of tiers.entries()) {
      const tierFolderId = await idFor(`type-abilities|folder|${type}|${t.tier}`);
      abilityFolders.push(folder(tierFolderId, typeFolderId, `${t.tier} Tier`, (tierIndex + 1) * 100));
      for (const [i, a] of t.abilities.entries()) {
        const entry = await registry.add("type-abilities", `${type}|${t.tier}|${a.name}`, "Item");
        abilityDocs.push(await abilityItem(entry.id, a, tierFolderId, (i + 1) * 100));
        a.entry = entry;
      }
    }
  }

  // Pass 2: the type pages, linking the abilities of each tier.
  for (const [typeIndex, type] of TYPES.entries()) {
    const {intro, pools, tiers} = parsed[type];
    const choiceLabel = tiers.find((t) => t.choiceLabel)?.choiceLabel ?? "Abilities";
    let html = `<p>${escapeHtml(intro)}</p>`;
    html += `<p><strong>Starting Pools:</strong> Might ${pools.Might}, Speed ${pools.Speed}, Intellect ${pools.Intellect}, plus 6 points to assign as you wish.</p>`;
    for (const t of tiers) {
      html += `<h3>${ordinalTier(t.tier)} ${type}</h3><ul>`;
      for (const f of t.features) {
        html += `<li><p><strong>${escapeHtml(f.label)}:</strong> ${linkSkills(f.text, registry, skillNames)}</p></li>`;
      }
      if (t.abilities.length) {
        const links = t.abilities.map((a) => registry.uuid(a.entry, a.name));
        const list = links.length > 1 ? `${links.slice(0, -1).join(", ")}, or` : links[0];
        html += `<li><p><strong>${escapeHtml(t.choiceLabel ?? choiceLabel)}:</strong> Choose two of ${list} from a lower tier. You can also swap one lower-tier ability for another from a lower tier.</p></li>`;
      }
      html += "</ul>";
    }
    html += `<p>Abilities marked supernatural need 10 levels of Stress from supernatural sources first (p27).</p>`;
    typeDocs.push(await journalDoc("types", type, html, {sort: (typeIndex + 1) * 100}));
  }

  return {
    types: {folders: [], docs: typeDocs},
    "type-abilities": {folders: [...typeFolders, ...abilityFolders], docs: abilityDocs}
  };
}

function folder(id, parent, name, sort) {
  return {
    type: "Item",
    folder: parent,
    name,
    color: null,
    sorting: "m",
    _id: id,
    description: "",
    sort,
    flags: {}
  };
}

async function abilityItem(id, a, folderId, sort) {
  const cost = a.costText ? `<p><strong>Cost:</strong> ${escapeHtml(a.costText)}.</p>` : "";
  const item = cypherItem({
    id,
    name: a.name,
    type: "ability",
    description: `${cost}<p>${escapeHtml(a.text)}</p>`,
    sort,
    basic: {cost: a.cost, pool: a.pool},
    settings: {
      general: {sorting: "Ability", spellTier: "low", unmaskedForm: "Mask"},
      rollButton: rollButton(a.pool, "Practiced")
    }
  });
  return {...item, folder: folderId};
}
