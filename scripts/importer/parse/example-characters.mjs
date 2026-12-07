/**
 * Example characters (Player's Guide, PDF pages 41-50): five sample sheets. Each sheet is an odd
 * page (the front: stats, abilities, skills, cyphers, attacks) and the even page after it (the
 * notes: equipment, Background, Connections, Character Arc).
 *
 * The sheets are rotated PDF forms with no form fields. Each text item is one line of text, and
 * the values sit at fixed spots on the template, so they are read by position from the pdf.js
 * items. Names are then looked up in the packs the other parsers already built, and the sheet
 * items are copies of those docs. A name that is not in a pack is recorded and skipped.
 */
import {idFor, escapeHtml} from "./docs.mjs";
import {rollButton} from "./system.mjs";

export const BOOK = "players-guide";
/** Odd pages are the front sheets. Each notes page is the page after its sheet. */
export const SHEET_PAGES = [41, 43, 45, 47, 49];
const PACK = "example-characters";
const ACTOR_IMG = "icons/environment/people/cleric-orange.webp";
const TOKEN_SRC = "modules/magnus-archives-qol-unofficial/assets/icons/magnuspc.webp";
const CYPHER_LIMIT = 2;

const POOL_LETTERS = {I: "Intellect", M: "Might", S: "Speed"};
/** The skill grid marks (an "x" in a column): T at y 716, S at y 731, I at y 743. */
const RATING_MARKS = [
  {y: 716, rating: "Trained"},
  {y: 731, rating: "Specialized"},
  {y: 743, rating: "Inability"}
];

/** Equipment names as the notes page writes them, when they differ from the pack name. */
const EQUIPMENT_ALIASES = {
  wallet: "Wallet",
  briefcase: "Secure briefcase",
  "duct tape": "Duct tape roll",
  "energy bars": "Energy bars, handful",
  lockpicks: "Lockpick set"
};

const norm = (text) =>
  text
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:])/g, "$1")
    .trim();
const keyOf = (name) =>
  name
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/\s+/g, " ")
    .trim();
const num = (text) => Number.parseInt(text, 10) || 0;

/** Items of one page: {s, x, y, up}. up is true for text that runs upward (the front sheet). */
async function pageItems(corpus, page) {
  const pdf = corpus.pdfs[BOOK];
  if (!pdf) throw new Error(`No PDF for book "${BOOK}".`);
  const content = await (await pdf.getPage(page)).getTextContent();
  return content.items
    .filter((item) => item.str.trim())
    .map((item) => ({
      s: item.str.trim(),
      x: item.transform[4],
      y: item.transform[5],
      up: item.transform[1] > 0
    }));
}

/** Items inside a box given as [x0, x1] and [y0, y1]. */
const inBox = (items, [x0, x1], [y0, y1]) => items.filter((it) => it.x >= x0 && it.x <= x1 && it.y >= y0 && it.y <= y1);

/** Joined text of the items in a box. */
const textIn = (items, x, y) =>
  norm(
    inBox(items, x, y)
      .map((it) => it.s)
      .join(" ")
  );

/**
 * Lines of rotated text: items that share an x are one line. `lineOrder` is "desc" or "asc" for
 * the order of the lines across the page; items inside a line follow the text direction.
 */
function readLines(items, lineOrder) {
  const lines = new Map();
  for (const it of items) {
    const key = Math.round(it.x);
    if (!lines.has(key)) lines.set(key, []);
    lines.get(key).push(it);
  }
  const keys = [...lines.keys()].sort((a, b) => (lineOrder === "desc" ? b - a : a - b));
  return keys.map((key) => {
    const parts = lines.get(key);
    const upward = parts[0].up;
    parts.sort((a, b) => (upward ? a.y - b.y : b.y - a.y));
    return {x: key, parts: parts.map((it) => it.s)};
  });
}

/** Pack docs by name. The first pack listed that has the name wins. */
function findDoc(packs, packNames, name) {
  const key = keyOf(name);
  for (const pack of packNames) {
    const doc = packs[pack]?.docs?.find((d) => keyOf(d.name) === key);
    if (doc) return doc;
  }
  return null;
}

/* ---------- front sheet ---------- */

/** Skill names and their grid marks. A name's marks sit under its x (the skill column). */
function readSkills(items) {
  const names = inBox(items, [315, 435], [534, 542]);
  const skills = [];
  for (const name of names) {
    const under = (test) => items.find((it) => Math.abs(it.x - name.x) <= 3 && test(it));
    const pool = under((it) => Boolean(POOL_LETTERS[it.s]) && it.y >= 699 && it.y <= 706);
    const mark = RATING_MARKS.find(({y}) => under((it) => it.s === "x" && Math.abs(it.y - y) <= 1.5));
    if (!mark) continue;
    skills.push({name: name.s, rating: mark.rating, pool: POOL_LETTERS[pool?.s] ?? "Intellect"});
  }
  return skills;
}

/** Ability headings are bold "Name (cost):" lines, each starting its own column. */
const HEADING = /^[A-Z][^:]{1,70}:$/;

function readAbilities(items) {
  const lines = readLines(inBox(items, [150, 470], [268, 470]), "asc");
  const names = [];
  for (const line of lines) {
    const first = line.parts[0] ?? "";
    if (!HEADING.test(first)) continue;
    names.push(
      first
        .replace(/:$/, "")
        .replace(/\s*\([^)]*\)\s*$/, "")
        .trim()
    );
  }
  return names;
}

/** Cypher names are the items with a "Level:" line one column to the right. */
function readCypherNames(items) {
  const names = [];
  for (const it of inBox(items, [50, 300], [534, 546])) {
    if (it.s === "Level:") continue;
    const level = items.find((o) => o.s === "Level:" && Math.abs(o.x - (it.x + 13)) <= 2 && Math.abs(o.y - it.y) <= 2);
    if (level) names.push(it.s.replace(/\s*\(instant\)$/i, "").trim());
  }
  return names;
}

/** Attack names sit on the top row (y 29), one per column (x 523 and up). */
function readAttackNames(items) {
  return inBox(items, [515, 550], [26, 32]).map((it) => it.s.replace(/\s*\([^)]*\)\s*$/, "").trim());
}

function readFront(items) {
  return {
    descriptor: textIn(items, [78, 90], [70, 90]),
    type: textIn(items, [78, 90], [155, 175]),
    focus: textIn(items, [108, 118], [90, 115]),
    tier: num(textIn(items, [148, 156], [55, 66])),
    effort: num(textIn(items, [148, 156], [128, 140])),
    pools: {
      might: {value: num(textIn(items, [245, 252], [36, 48])), edge: num(textIn(items, [245, 252], [76, 86]))},
      speed: {value: num(textIn(items, [245, 252], [106, 120])), edge: num(textIn(items, [245, 252], [148, 160]))},
      intellect: {value: num(textIn(items, [245, 252], [184, 198])), edge: num(textIn(items, [245, 252], [222, 236]))}
    },
    skills: readSkills(items),
    abilities: readAbilities(items),
    cypherNames: readCypherNames(items),
    attackNames: readAttackNames(items)
  };
}

/* ---------- notes page ---------- */

/** Text of a notes box: lines run top to bottom, and the lines go right to left across the page. */
function boxText(items, x, y) {
  const lines = readLines(inBox(items, x, y), "desc");
  return norm(lines.map((line) => line.parts.join(" ")).join(" "));
}

/**
 * Splits an equipment list ("Everyday clothing, purse or wallet, smartphone, and multitool.")
 * into groups. Each group is a list of alternatives: "purse or wallet" is one group of two.
 * A name that the packs know whole ("journal and pen") is not split on its "and".
 */
function equipmentGroups(text, known) {
  const cleaned = text
    .replace(/Easy access.*?following:/i, ",")
    .replace(/\([^)]*\)/g, "")
    .replace(/\.\s*/g, ", ");
  const groups = [];
  for (const raw of cleaned.split(/,\s*/)) {
    const part = raw.replace(/^(a|an|two|one|handful of)\s+/i, "").trim();
    if (!part) continue;
    if (known(part)) {
      groups.push([part]);
      continue;
    }
    for (const piece of part.split(/\s+and\s+/i)) {
      const alts = piece
        .replace(/^and\s+/i, "")
        .split(/\s+or\s+/i)
        .map((alt) => alt.trim())
        .filter(Boolean);
      if (alts.length) groups.push(alts);
    }
  }
  return groups;
}

/**
 * The notes page has three bands of rotated text. Top band (y above 506): Background, then
 * Connections, one flow. Arc band (below y 506, right side): the Character Arc. Left band:
 * equipment. A little band in the middle holds NOTES. Each band reads right to left by line.
 */
function readNotes(items) {
  // Drops the portrait caption ("Picture of you and your friends"), which shares a column with the
  // equipment, and the NOTES heading, which the notes box would otherwise pick up.
  const text = items.filter((it) => !/^Picture of/.test(it.s) && it.s !== "NOTES");
  const top = boxText(text, [360, 540], [506, 770]);
  const [background, connections = ""] = top.split(/\s*Connections:\s*/);
  const arc = boxText(text, [470, 540], [250, 505.9]);
  const notes = boxText(text, [325, 358], [150, 412]);
  const equipment = boxText(text, [55, 186], [300, 770]);
  const parts = equipment.split(/(Basic Equipment:|Provided by Organization:|Additional Equipment:)/i);
  const sections = {};
  for (let i = 1; i < parts.length; i += 2) {
    sections[parts[i].toLowerCase()] = norm(parts[i + 1] ?? "");
  }
  return {
    background: norm(background.replace(/^Background\s*/i, "")),
    arc,
    connections: norm(connections),
    notes,
    basic: sections["basic equipment:"] ?? "",
    provided: sections["provided by organization:"] ?? "",
    additional: sections["additional equipment:"] ?? ""
  };
}

/* ---------- building the actor ---------- */

/** A copy of a pack doc, placed in the actor. */
async function embed(actorName, doc, sort) {
  const copy = structuredClone(doc);
  copy._id = await idFor(`${PACK}|${actorName}|${doc.type}|${doc.name}`);
  copy.folder = null;
  copy.sort = sort;
  copy.ownership = {default: 0};
  copy.effects ??= [];
  copy.flags ??= {};
  return copy;
}

async function buildActor(packs, sheet, registry, report) {
  const front = readFront(sheet.front);
  const notes = readNotes(sheet.notes);
  const name = `${front.descriptor} ${front.type}`;
  const embedded = [];
  let sort = 400;

  for (const ability of front.abilities) {
    const doc = findDoc(packs, ["type-abilities", "focus-abilities"], ability);
    if (!doc) report.missing.push({character: name, kind: "ability", label: ability});
    else embedded.push(await embed(name, doc, (sort += 100)));
  }

  for (const skill of front.skills) {
    const doc = findDoc(packs, ["skills"], skill.name);
    if (!doc) {
      report.missing.push({character: name, kind: "skill", label: skill.name});
      continue;
    }
    const copy = await embed(name, doc, (sort += 100));
    copy.system.basic = {...copy.system.basic, rating: skill.rating};
    copy.system.settings = {...copy.system.settings, rollButton: rollButton(skill.pool, skill.rating)};
    embedded.push(copy);
  }

  for (const attack of front.attackNames) {
    const doc =
      findDoc(packs, ["weapons-and-armors"], attack) ??
      findDoc(packs, ["weapons-and-armors"], attack.replace(/s$/, ""));
    if (!doc) report.missing.push({character: name, kind: "attack", label: attack});
    else embedded.push(await embed(name, doc, (sort += 100)));
  }

  for (const cypher of front.cypherNames) {
    const doc = findDoc(packs, ["cyphers"], cypher);
    if (!doc) report.missing.push({character: name, kind: "cypher", label: cypher});
    else embedded.push(await embed(name, doc, (sort += 100)));
  }

  const known = (text) => Boolean(findDoc(packs, ["equipment"], text));
  for (const list of [notes.basic, notes.provided, notes.additional]) {
    for (const group of equipmentGroups(list, known)) {
      // With "A or B", the sheet lets the player pick either. The pack has both, so the last
      // alternative found is used (wallet for "purse or wallet", as the example sheet has).
      const docs = group.map((alt) => findDoc(packs, ["equipment"], EQUIPMENT_ALIASES[alt.toLowerCase()] ?? alt));
      const doc = docs.filter(Boolean).at(-1);
      if (!doc) {
        report.missing.push({character: name, kind: "equipment", label: group.join(" or ")});
        continue;
      }
      if (embedded.some((e) => e.name === doc.name)) continue;
      embedded.push(await embed(name, doc, (sort += 100)));
    }
  }

  const p = front.pools;
  const sections = [];
  if (notes.background) sections.push(`<h2>Background</h2><p>${escapeHtml(notes.background)}</p>`);
  if (notes.connections) sections.push(`<h2>Connections</h2><p>${escapeHtml(notes.connections)}</p>`);
  if (notes.arc) {
    const match = notes.arc.match(/^([^:]{3,70}):\s*(.*)$/);
    const body = match ? `<strong>${escapeHtml(match[1])}:</strong> ${escapeHtml(match[2])}` : escapeHtml(notes.arc);
    sections.push(`<h2>Character Arc</h2><p>${body}</p>`);
  }
  const equipNotes = [];
  if (notes.provided)
    equipNotes.push(`<p><strong>Provided by the organization:</strong> ${escapeHtml(notes.provided)}</p>`);
  if (notes.additional) equipNotes.push(`<p><strong>Additional:</strong> ${escapeHtml(notes.additional)}</p>`);
  if (equipNotes.length) {
    equipNotes.push(
      "<p>Tier 1 advancement options: Increase Capabilities (+4 points across stat Pools), Move Toward Perfection (+1 Edge), Extra Effort (+1 Effort), Skill Training, or Other Options (p141).</p>"
    );
    sections.push(`<h2>Equipment Notes</h2>${equipNotes.join("")}`);
  }
  if (notes.notes) sections.push(`<h2>Notes</h2><p>${escapeHtml(notes.notes)}</p>`);

  const actor = {
    _id: await idFor(`${PACK}|${name}`),
    name,
    type: "pc",
    img: ACTOR_IMG,
    system: {
      version: 3,
      basic: {
        descriptor: front.descriptor,
        type: front.type,
        focus: front.focus,
        tier: front.tier,
        effort: front.effort,
        xp: 0
      },
      pools: {
        might: {value: p.might.value, max: p.might.value, edge: p.might.edge},
        speed: {value: p.speed.value, max: p.speed.value, edge: p.speed.edge},
        intellect: {value: p.intellect.value, max: p.intellect.value, edge: p.intellect.edge}
      },
      combat: {stress: {quantity: 0, levels: 0, supernaturalLevels: 0}},
      equipment: {cypherLimit: CYPHER_LIMIT},
      description: `<p>Sample starting character from The Magnus Archives Player's Guide: a ${escapeHtml(front.descriptor)} ${escapeHtml(front.type)} who ${escapeHtml(front.focus)}. Tier ${front.tier}, ready to play.</p>`,
      notes: sections.join(""),
      gmNotes: "",
      settings: {
        general: {additionalPool: {active: true, label: "The Eye", hasEdge: true}},
        combat: {stress: {active: true}}
      }
    },
    items: embedded,
    effects: [],
    folder: null,
    sort: 100,
    ownership: {default: 0},
    flags: {},
    prototypeToken: {
      name,
      texture: {src: TOKEN_SRC},
      actorLink: true,
      sight: {enabled: true},
      disposition: 1
    }
  };
  await registry.add(PACK, name, "Actor");
  return actor;
}

/**
 * The five example characters as actor docs. `packs` is the object the other parsers returned
 * ({skills: {docs}, ...}), and `registry` is the shared Registry. Returns {folders, docs}.
 * Items the packs do not have are skipped and listed in `missing` (also logged to the console).
 */
export async function parseExampleCharacters(corpus, registry, packs) {
  const docs = [];
  const missing = [];
  const report = {missing};
  for (const front of SHEET_PAGES) {
    const sheet = {
      front: await pageItems(corpus, front),
      notes: await pageItems(corpus, front + 1)
    };
    docs.push(await buildActor(packs, sheet, registry, report));
  }
  for (const row of missing)
    console.warn(`example-characters: ${row.character}: no ${row.kind} "${row.label}" in parsed packs`);
  return {folders: [], docs, missing};
}
