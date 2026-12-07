/**
 * NPCs and monsters (rulebook chapter 12, PDF pages 197-249). Two kinds of entry:
 *  - the Animals and People tables (PDF page 197): one row is a level, a health default of 3 per
 *    level (or the "health N" modification), and a damage rule from the level.
 *  - monster stat blocks: a name and "N (M)" level line at the top of a page, then labeled lines
 *    (Related Entity, Health, Damage Inflicted, ...), ability paragraphs, and sidebars at the end.
 * Fiction is set in a monospace font, so it is dropped before any line is read. Sidebars that
 * hold a small stat line ("Bodyguard: level 3") become their own NPCs, filed under the block they
 * sit in.
 */
import {idFor, escapeHtml, joinLines} from "./docs.mjs";
import {streamLines} from "../pdf/layout.mjs";

const BOOK_ID = "core";
const BOOK_TITLE = "The Magnus Archives Roleplaying Game";
const IMG = "assets/magnus-archives/avatar.webp";
const MONSTER_PAGES = [197, 248];
const TABLE_PAGE = 197;
/** This book prints its page number two below the PDF page index. */
const PAGE_OFFSET = 2;
const HEADER_BAND = 60;
const FOOTER_BAND = 45;

const HEADING = /^[A-Z][A-Z'’"!?.,\- ()]+$/;
const LEVEL_LINE = /^(\d+) \((\d+)\)$/;
const CROSS_REF = /,\s*page \d+\.?$/i;
const INLINE_BOX = /^([A-Z][^:]{1,50}): level (\d+)\b/;
const ABILITY = /^([A-Z][A-Za-z’' \-]{1,40}):\s*(.*)$/;

/** Labels that open a field, in the order a block uses them. */
const LABELS = [
  ["related", /^Related Entity:\s*(.*)$/],
  ["health", /^Health:\s*(.*)$/],
  ["damage", /^Damage Inflicted:\s*(.*)$/],
  ["movement", /^Movement:\s*(.*)$/],
  ["modifications", /^Modifications:\s*(.*)$/],
  ["combat", /^Combat:\s*(.*)$/],
  ["interaction", /^Interaction:\s*(.*)$/],
  ["use", /^Use:\s*(.*)$/],
  ["gm", /^GM intrusion:\s*(.*)$/i]
];
const HEADER_FIELDS = new Set(["related", "health", "damage", "movement", "modifications"]);

/** Lines of one PDF page in stream order, with fiction (monospace) and page margins removed. */
async function pageLines(corpus, pageNo) {
  const pdf = corpus.pdfs[BOOK_ID];
  if (!pdf) throw new Error(`No PDF for book "${BOOK_ID}".`);
  const page = await pdf.getPage(pageNo);
  const viewport = page.getViewport({scale: 1});
  const content = await page.getTextContent();
  const items = content.items.filter((item) => content.styles[item.fontName]?.fontFamily !== "monospace");
  const lines = streamLines({items})
    .filter((line) => line.y <= viewport.height - HEADER_BAND && line.y >= FOOTER_BAND)
    .filter((line) => !/^\d{1,3}$/.test(line.text))
    .map((line) => ({...line, page: pageNo}));
  // Some pages list a block's body before its heading in the content stream. The heading is at
  // the top of its page, so move it first.
  const top = lines.findIndex((line) => isHeadingLine(line, lines));
  if (top > 0) lines.unshift(...lines.splice(top, 1));
  return lines;
}

/** A block heading: capitals near the top of a page, with an "N (M)" level line on that page. */
function isHeadingLine(line, lines) {
  if (line.y < 680 || !HEADING.test(line.text)) return false;
  return lines.some((other) => other.page === line.page && other.y >= 680 && LEVEL_LINE.test(other.text));
}

/**
 * Splits the chapter into monster blocks and inline stat sidebars. A block starts at a heading
 * line (capitals, top of the page) that has an "N (M)" level line beside it on the same page.
 */
export function splitBlocks(lines) {
  const blocks = [];
  const inline = [];
  const consumed = new Set();
  lines.forEach((line, index) => {
    if (consumed.has(index)) return;
    if (isHeadingLine(line, lines)) {
      const level = lines.find((other) => other.page === line.page && other.y >= 680 && LEVEL_LINE.test(other.text));
      const [, lvl, max] = level.text.match(LEVEL_LINE);
      blocks.push({name: titleCase(line.text), level: lvl, levelText: `${lvl} (${max})`, page: line.page, lines: []});
      consumed.add(index);
      return;
    }
    // Inline stat sidebar: "Name: level N ..." on one line, or "Name:" with "level N" below it.
    const box = inlineStart(line, lines[index + 1]);
    if (box && blocks.length) {
      const boxLines = [line];
      consumed.add(index);
      if (box.split) {
        boxLines.push(lines[index + 1]);
        consumed.add(index + 1);
      }
      let prev = boxLines.at(-1);
      for (let j = index + boxLines.length; j < lines.length && boxLines.length < 12; j++) {
        const next = lines[j];
        if (next.page !== line.page && next.page > line.page + 1) break;
        if (LABELS.some(([, re]) => re.test(next.text)) || CROSS_REF.test(next.text)) break;
        if (Math.abs(next.x - line.x) > box.tolerance) break;
        // A box is a run of lines one line apart; a bigger jump means the box has ended.
        if (prev.page === next.page && prev.y - next.y > 16) break;
        prev = next;
        boxLines.push(next);
        consumed.add(j);
      }
      inline.push({
        name: box.name,
        level: box.level,
        text: boxLines.map((l) => l.text).join(" "),
        host: blocks.length - 1,
        page: line.page
      });
      return;
    }
    // Level and top-band lines sit beside the heading, not in the body.
    const isLabel = LABELS.some(([, re]) => re.test(line.text));
    if (!isLabel && (line.y >= 680 || LEVEL_LINE.test(line.text))) return;
    if (blocks.length) blocks.at(-1).lines.push(line);
  });
  return {blocks, inline};
}

/**
 * A sidebar stat line: "Colony: level 2; ..." or a name ending in a colon with "level 7, ..." on the
 * next line. Returns {name, level, split, tolerance} or null.
 */
function inlineStart(line, next) {
  const same = line.text.match(INLINE_BOX);
  if (same) return {name: same[1].trim(), level: same[2], split: false, tolerance: 8};
  const label = line.text.match(/^(.+):$/);
  const level = next?.text.match(/^level (\d+)\b/);
  if (label && level && !LABELS.some(([, re]) => re.test(line.text))) {
    return {name: label[1].trim(), level: level[1], split: true, tolerance: 30};
  }
  return null;
}

/** Words in the heading are capitals. "THE MAN WHO WASN'T THERE" -> "The Man Who Wasn't There". */
const SMALL_WORDS = new Set(["of", "and", "the", "who", "there", "to"]);
export const titleCase = (text) =>
  text
    .toLowerCase()
    .replace(/[^\s\-(,]+/g, (word, offset) =>
      offset > 0 && SMALL_WORDS.has(word) ? word : word.charAt(0).toUpperCase() + word.slice(1)
    );

/** Block lines -> labeled fields and sections. Sidebars after "Use" go to notes or GM intrusion. */
export function parseBody(lines) {
  const out = {
    intro: [],
    related: "",
    health: "",
    damage: "",
    movement: "",
    modifications: "",
    combat: [],
    interaction: [],
    use: [],
    notes: [],
    gm: []
  };
  let section = "intro";
  let paragraph = null;
  // The flavor text sits above the stat labels on the same page, but the stream can list it after
  // them. Lines above the first label on its page are the intro.
  const first = lines.find((line) => LABELS.some(([, re]) => re.test(line.text)));
  const aboveFirst = (line) => first && line.page === first.page && line.y > first.y + 1;

  for (const line of lines) {
    const text = line.text;
    const label = LABELS.find(([, re]) => re.test(text));
    if (!label && aboveFirst(line)) {
      out.intro.push(line);
      continue;
    }
    if (label) {
      const [key, re] = label;
      const value = text.match(re)[1];
      section = key;
      paragraph = null;
      if (HEADER_FIELDS.has(key)) out[key] = value;
      else if (key === "combat") {
        if (value) {
          paragraph = {name: null, lines: [{text: value}]};
          out.combat.push(paragraph);
        }
      } else if (key === "gm") out.gm.push({text: value});
      else if (key === "interaction" || key === "use") {
        out[key].push({text: value});
      }
      continue;
    }
    if (section === "intro") {
      out.intro.push(line);
      continue;
    }
    if (HEADER_FIELDS.has(section)) {
      out[section] = `${out[section]} ${text}`.trim();
      continue;
    }
    if (CROSS_REF.test(text) && section !== "intro") {
      out.notes.push(text);
      continue;
    }
    if (section === "gm") {
      out.gm.push({text});
      continue;
    }
    if (section === "combat") {
      const ability = text.match(ABILITY);
      if (ability && !LABELS.some(([, re]) => re.test(text))) {
        paragraph = {name: ability[1], lines: [{text: ability[2]}]};
        out.combat.push(paragraph);
      } else if (paragraph) paragraph.lines.push({text});
      else {
        paragraph = {name: null, lines: [{text}]};
        out.combat.push(paragraph);
      }
      continue;
    }
    if (section === "interaction" || section === "use") {
      out[section].push({text});
    }
  }
  return out;
}

/** Health text -> number. "23" or "Serious injury" -> the number, or null. */
const num = (text) => {
  const match = String(text ?? "").match(/\d+/);
  return match ? Number(match[0]) : null;
};

/** Damage text -> stress or injury number. "Serious injury" uses the level. */
function damageOf(text, level) {
  const stress = String(text ?? "").match(/(\d+) points? of Stress/i);
  if (stress) return Number(stress[1]);
  return level;
}

/** The first two sentences of a flavor text, the short summary the description field holds. */
export function leadSentences(text) {
  const match = text.match(/^.*?[.!?](\s.*?[.!?])?(\s|$)/);
  return (match ? match[0] : text).trim();
}

/** Monster block -> the doc fields the YAML uses. */
export function monsterDoc(block, body) {
  const level = Number(block.level);
  const health = num(body.health) ?? level * 3;
  const damage = damageOf(body.damage, level);
  const intro = joinLines(body.intro);
  const description = leadSentences(intro);
  const field = (label, value) => (value ? `<p><strong>${label}:</strong> ${escapeHtml(value)}</p>` : "");
  const combat = body.combat
    .map((p) => {
      const text = escapeHtml(joinLines(p.lines));
      return p.name ? `<p><strong>${escapeHtml(p.name)}:</strong> ${text}</p>` : `<p>${text}</p>`;
    })
    .join("");
  const section = (title, items) => {
    const text = items
      .map((item) => item.text ?? "")
      .filter(Boolean)
      .join(" ");
    return text ? `<h3>${title}</h3><p>${escapeHtml(text)}</p>` : "";
  };
  const notes = body.notes.length ? `<h3>Notes</h3><p>${escapeHtml(body.notes.join(" "))}</p>` : "";
  const gm = body.gm.length ? `<h3>GM Intrusion</h3><p>${escapeHtml(body.gm.map((g) => g.text).join(" "))}</p>` : "";
  const notesHtml = [
    `<p>${escapeHtml(intro)}</p>`,
    field("Level", block.levelText),
    field("Related Entity", body.related),
    field("Health", body.health),
    field("Damage Inflicted", body.damage),
    field("Movement", body.movement),
    field("Modifications", body.modifications),
    combat ? `<h3>Combat</h3>${combat}` : "",
    section("Interaction", body.interaction),
    section("Use", body.use),
    notes,
    `<p><em>${BOOK_TITLE}, p${block.page - PAGE_OFFSET}.</em></p>`,
    gm
  ].join("");
  return {
    level,
    health,
    damage,
    description,
    related: body.related.replace(/\.$/, "").trim(),
    notes: notesHtml,
    page: block.page - PAGE_OFFSET
  };
}

/** Table rows (Animals, People) on PDF page 197 -> {name, level, mods} rows. */
export function tableRows(lines) {
  const rows = {animals: [], people: []};
  let group = null;
  for (const line of lines) {
    if (/^ANIMALS$/.test(line.text)) group = "animals";
    else if (/^PEOPLE$/.test(line.text)) group = "people";
    else if (/^Besides monsters/.test(line.text)) group = null;
    if (!group) continue;
    const row = line.text.match(/^([A-Z][A-Za-z’',\- ]+?) (\d+) (.+)$/);
    if (row)
      rows[group].push({
        name: row[1].trim(),
        level: Number(row[2]),
        mods: row[3].replace(/^[^A-Za-z0-9]+$/, "").trim()
      });
  }
  return rows;
}

/**
 * Related Entity text -> folder name. "The Stranger" -> "The Stranger", "Any, usually..." -> "Any
 * Entity". A longer sentence ("The Deliverymen have served many Entities ... The Stranger") takes
 * the first "The X" that is not the monster's own name.
 */
export function folderNameFor(related, name = "") {
  if (/^(Any|All)(,| |$)/.test(related)) return "Any Entity";
  const names = [...related.matchAll(/The [A-Z][A-Za-z]+/g)].map((m) => m[0]);
  if (related.split(/\s+/).length <= 4) return names[0] ?? null;
  const own = new Set(name.toLowerCase().split(/\W+/));
  return names.find((n) => !own.has(n.slice(4).toLowerCase())) ?? null;
}

/** Stream lines of the monster pages, in reading order. */
export async function monsterLines(corpus) {
  const out = [];
  for (let p = MONSTER_PAGES[0]; p <= MONSTER_PAGES[1]; p++) out.push(...(await pageLines(corpus, p)));
  return out;
}

export async function parseNpcs(corpus, registry) {
  const {blocks, inline} = splitBlocks(await monsterLines(corpus));

  const folderOrder = [];
  const folders = new Map();
  const docs = [];
  const sortBase = {monsters: 100, animals: 5000, people: 5800};

  const folderEntry = async (name) => {
    if (!name) return null;
    if (!folders.has(name)) {
      folderOrder.push(name);
      const id = await idFor(`npcs|folder|${name}`);
      folders.set(name, id);
    }
    return folders.get(name);
  };

  const npcDoc = async ({
    name,
    level,
    health,
    damage,
    description,
    notes,
    folder,
    sort,
    page,
    disposition,
    img = IMG
  }) => {
    const id = await idFor(`npcs|${name}`);
    return {
      _id: id,
      name,
      type: "npc",
      img,
      system: {
        version: 3,
        basic: {level: Number(level)},
        pools: {health: {value: health, max: health}},
        combat: {damage, armor: 0},
        description: description ? `<p>${escapeHtml(description)}</p>` : "",
        notes
      },
      items: [],
      effects: [],
      folder,
      sort,
      ownership: {default: 0},
      flags: {
        "magnus-archives-qol-unofficial": {source: {source: {book: BOOK_TITLE, page: String(page), sidebar: false}}}
      },
      prototypeToken: {
        name,
        texture: {src: img},
        actorLink: false,
        sight: {enabled: false},
        disposition
      }
    };
  };

  // Named monsters, in book order.
  const hostFolder = new Map();
  for (const [i, block] of blocks.entries()) {
    const body = parseBody(block.lines);
    const doc = monsterDoc(block, body);
    const folderName = folderNameFor(doc.related, block.name);
    hostFolder.set(i, folderName);
    docs.push(
      await npcDoc({
        name: block.name,
        level: doc.level,
        health: doc.health,
        damage: doc.damage,
        description: doc.description,
        notes: doc.notes,
        folder: await folderEntry(folderName),
        sort: sortBase.monsters * (i + 1),
        page: doc.page,
        disposition: -1
      })
    );
  }

  // Sidebar stat lines inside a monster block. A repeated name keeps its last copy.
  const lastCopy = new Map(inline.map((box, i) => [box.name, i]));
  for (const [i, box] of inline.entries()) {
    if (lastCopy.get(box.name) !== i) continue;
    const health = num(box.text.match(/health \d+/i)?.[0]) ?? Number(box.level) * 3;
    const folderName = hostFolder.get(box.host) ?? null;
    docs.push(
      await npcDoc({
        name: box.name,
        level: box.level,
        health,
        damage: damageOf(box.text, Number(box.level)),
        description: "",
        notes: `<p>${escapeHtml(box.text)}</p><p><em>${BOOK_TITLE}, p${box.page - PAGE_OFFSET}.</em></p>`,
        folder: await folderEntry(folderName),
        sort: sortBase.monsters * (blocks.length + i + 1),
        page: box.page - PAGE_OFFSET,
        disposition: -1
      })
    );
  }

  // Animals and People tables.
  const tableLines = await corpus.lines(BOOK_ID, TABLE_PAGE, TABLE_PAGE, "geometric");
  const rows = tableRows(tableLines);
  const tableDoc = async (row, group, index, folderName) => {
    const healthMod = row.mods.match(/health (\d+)/);
    const health = healthMod ? Number(healthMod[1]) : row.level * 3;
    // "Knife deals 3 points of Stress" is the damage, not a modification.
    const deals = row.mods.match(/deals (\d+) points? of Stress/i);
    const damage = deals ? Number(deals[1]) : damageOf(null, row.level);
    const damageText = deals
      ? `${row.mods.replace(/\.$/, "")}.`
      : row.level <= 3
        ? `${row.level} point${row.level > 1 ? "s" : ""} of Stress`
        : "Serious injury";
    const mods = deals ? "" : row.mods;
    const movement = /long distance/i.test(row.mods) ? "Long" : "Short";
    const notes = [
      `<p><strong>Level:</strong> ${row.level} (${row.level * 3})</p>`,
      `<p><strong>Health:</strong> ${health}</p>`,
      `<p><strong>Damage Inflicted:</strong> ${escapeHtml(damageText)}</p>`,
      `<p><strong>Movement:</strong> ${movement}</p>`,
      mods ? `<p><strong>Modifications:</strong> ${escapeHtml(mods.replace(/\.$/, ""))}</p>` : "",
      `<p><em>${BOOK_TITLE}, p195.</em></p>`
    ].join("");
    return npcDoc({
      name: row.name,
      level: row.level,
      health,
      damage,
      description: "",
      notes,
      folder: await folderEntry(folderName),
      sort: (group === "animals" ? sortBase.animals : sortBase.people) + 100 * index,
      page: 195,
      disposition: 0
    });
  };
  for (const [i, row] of rows.animals.entries()) docs.push(await tableDoc(row, "animals", i, "Animals"));
  for (const [i, row] of rows.people.entries()) docs.push(await tableDoc(row, "people", i, "People"));

  for (const doc of docs) await registry.add("npcs", doc.name, "Actor");

  const folderDocs = folderOrder.map((name, i) => ({
    _id: folders.get(name),
    name,
    type: "Actor",
    folder: null,
    color: null,
    sorting: "a",
    description: "",
    sort: 100 * (i + 1),
    flags: {}
  }));
  return {folders: folderDocs, docs};
}
