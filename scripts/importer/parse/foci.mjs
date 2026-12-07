/**
 * Foci (chapter 4, PDF pages 62-98) and the abilities they grant.
 *
 * A focus is a journal entry: its description, connection choices, equipment, effect and GM
 * intrusion suggestions, then the abilities by tier, each linked with @UUID. Each ability is an
 * Item in its focus's folder of the focus-abilities pack. The Avatar foci (p91-98) are one extra
 * focus per Entity: shared requirements, feeding, and that Entity's powers, which are abilities in
 * the "Avatar Powers" folder.
 *
 * Reading: lines are taken in stream order, page by page. Margin lines (x < 60 or x >= 440) hold
 * GM intrusion notes and page references, so they are read apart from body text. Page 91 prints
 * the Avatar intro between two tier lists, so the intro is captured by its opening sentence.
 */
import {cypherItem, rollButton} from "./system.mjs";
import {escapeHtml, idFor, journalDoc, joinLines, para} from "./docs.mjs";

export const FOCI_BOOK = "core";
export const FOCI_PAGES = [62, 98];

// Names are read from the PDF (see readHeadings). These counts only check that the read worked.
/** Focus headings in the book (18). */
export const FOCUS_COUNT = 18;
/** Entities with an Avatar focus (14). The Extinction has no Avatars, so it is not counted. */
export const ENTITY_COUNT = 14;

export const AVATAR_FOCUS = "Serves as an Avatar";
export const AVATAR_FOLDER = "Avatar Powers";
const AVATAR_FOLDER_NAME = "Avatars";
const AVATAR_NOTE =
  "However, these are mere suggestions; you may have a different idea of where you want your abilities to go. Work with your GM to customize your Entity-specific power in a way that most speaks to your conception of an Avatar.";

const TIER = /^TIER (\d)$/;
const LABEL = /^(Connection|Additional Equipment|Minor Effect Suggestion|Major Effect Suggestion):\s*(.*)$/;
const LABEL_KEY = {
  Connection: "conn",
  "Additional Equipment": "equip",
  "Minor Effect Suggestion": "minor",
  "Major Effect Suggestion": "major"
};
const CAPS = /^[A-Z][A-Z'’\- ]*[A-Z]$/;
// "Name: text", or "Name (N Pool points[ and M Stress]): text" for an ability with a cost.
// The text after the colon may be on the next line, so it can be empty.
const ABILITY = /^([A-Z][A-Za-z'’\- ]{1,50}?)(?: \((\d+\+? (?:Intellect|Might|Speed) points?[^()]*)\))?:(?: (.*))?$/;
const SMALL_WORDS = new Set([
  "a",
  "an",
  "and",
  "as",
  "at",
  "by",
  "for",
  "from",
  "in",
  "into",
  "of",
  "on",
  "or",
  "out",
  "the",
  "to",
  "with"
]);
// The first half of a cost that the PDF wraps onto the next line.
const ABILITY_OPEN = /^[A-Z][A-Za-z'’\- ]{1,50}? \(\d+\+?(?: (?:Intellect|Might|Speed)[^()]*)?$/;
const TAILS = ["Action.", "Enabler.", "Supernatural ability."];
// A line that ends an ability's text. Pull quotes after it are not part of the ability.
const ENDS = /(?:\b(?:Enabler|Action)\.|^Supernatural ability\.)$/;

/** Ability names are title-cased, so "All Avatars have these abilities:" is not one. */
const isAbilityName = (name) =>
  name.split(" ").every((word, i) => (i === 0 ? /^[A-Z]/.test(word) : /^[A-Z]/.test(word) || SMALL_WORDS.has(word)));

const norm = (text) => text.replace(/’/g, "'").replace(/\s+/g, " ").trim();
const flow = (lines) => joinLines(lines.map((text) => ({text})));
const isCaps = (text) => text.length >= 4 && CAPS.test(text) && text === text.toUpperCase();

/**
 * Title case for a printed all-caps heading: "CARRIES A GUN" → "Carries a Gun". Small words stay
 * lower case except first, as the book's own headings do.
 */
function titleCase(text) {
  return text
    .toLowerCase()
    .split(" ")
    .map((word, i) => (i > 0 && SMALL_WORDS.has(word) ? word : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(" ");
}

/**
 * The all-caps headings of chapter 4 with the body lines under each (up to the next heading).
 * Main column only: margin lines (x < 60 or x >= 440) are GM notes and page references.
 */
export async function readHeadings(corpus) {
  const headings = [];
  for (let page = FOCI_PAGES[0]; page <= FOCI_PAGES[1]; page++) {
    for (const line of await corpus.page(FOCI_BOOK, page, "stream")) {
      const text = line.text.replace(/\s+/g, " ").trim();
      if (!text || line.x < 60 || line.x >= 440) continue;
      if (isCaps(text)) headings.push({text, body: []});
      else headings.at(-1)?.body.push(text);
    }
  }
  return headings;
}

/**
 * Focus names are the headings whose body has a Connection line (the other headings are the
 * chapter title, FOLLOWERS, BADGE OR WARRANT CARD and so on). Entity names are the headings after
 * POWERS OF AN AVATAR, except the one whose body says it has no Avatars (THE EXTINCTION).
 */
export function nameLists(headings) {
  const focusNames = headings
    .filter((h) => h.body.some((text) => text.startsWith("Connection:")))
    .map((h) => titleCase(h.text));
  const powers = headings.findIndex((h) => h.text === "POWERS OF AN AVATAR");
  if (powers < 0) throw new Error("POWERS OF AN AVATAR heading not found in the PDF.");
  const entityNames = headings
    .slice(powers + 1)
    .filter((h) => !/has no Avatars/.test(h.body.join(" ")))
    .map((h) => titleCase(h.text));
  if (focusNames.length !== FOCUS_COUNT) {
    throw new Error(`Expected ${FOCUS_COUNT} focus headings in the PDF, found ${focusNames.length}: ${focusNames}`);
  }
  if (entityNames.length !== ENTITY_COUNT) {
    throw new Error(`Expected ${ENTITY_COUNT} Entity headings in the PDF, found ${entityNames.length}: ${entityNames}`);
  }
  return {focusNames, entityNames};
}

function newState() {
  return {
    focus: null,
    avatar: null, // "intro" | "powers" | "entity" | "ignore" | null
    entity: null,
    mode: "none",
    tier: null,
    ability: null,
    pending: null,
    choice: null,
    lastChoice: null,
    part: null,
    introCapture: false,
    gm: false,
    gmY: 0,
    focuses: [],
    entities: [],
    abilities: [],
    abilityByKey: new Map(),
    intro: [],
    reqs: [],
    feed: []
  };
}

function startFocus(st, name) {
  const focus = {
    name,
    sections: {body: [], conn: [], equip: [], minor: [], major: [], gm: [], extra: []},
    connItems: [],
    refs: [],
    choices: {}
  };
  st.focuses.push(focus);
  Object.assign(st, {
    focus,
    avatar: null,
    mode: "body",
    tier: null,
    ability: null,
    pending: null,
    choice: null,
    lastChoice: null
  });
}

function startAvatarIntro(st) {
  Object.assign(st, {focus: null, avatar: "intro", part: "intro", ability: null, pending: null, choice: null});
}

function startPowers(st) {
  Object.assign(st, {focus: null, avatar: "powers", ability: null, pending: null, choice: null});
}

function startEntity(st, name) {
  const entity = {name, refs: []};
  st.entities.push(entity);
  Object.assign(st, {focus: null, avatar: "entity", entity, ability: null, pending: null, choice: null});
}

/** Opens an ability from an "ability" match. A name seen before keeps its first text. */
function openAbility(st, match, group, tier, owner) {
  const name = norm(match[1]);
  if (owner) owner.refs.push({tier, name});
  // The book repeats some abilities in more than one focus (Skill With Attacks). Each focus keeps its own.
  const key = `${group}|${name}`;
  if (st.abilityByKey.has(key)) {
    st.ability = {parts: []};
    return true;
  }
  const ability = {name, group, cost: match[2] ?? null, parts: [match[3] ?? ""]};
  st.abilityByKey.set(key, ability);
  st.abilities.push(ability);
  Object.assign(st, {ability, lastChoice: null});
  return true;
}

/** Adds a line to the open ability. A line that ends the ability closes it. */
function continueAbility(st, line) {
  if (!st.ability) return false;
  st.ability.parts.push(line);
  if (ENDS.test(line)) {
    st.closed = st.ability;
    st.ability = null;
  }
  return true;
}

/** Reads one line as ability text. Returns false when the line is not part of an ability. */
function abilityLine(st, text, group, tier, owner) {
  if (!st.pending && ABILITY_OPEN.test(text)) {
    st.pending = text;
    return true;
  }
  const line = st.pending ? `${st.pending} ${text}` : text;
  st.pending = null;
  const match = line.match(ABILITY);
  if (match && isAbilityName(match[1].trim())) return openAbility(st, match, group, tier, owner);
  return continueAbility(st, line);
}

/** Ends the open "Ability Choice" line: its names are resolved later, once every ability is known. */
function closeChoice(st) {
  const {text, tier} = st.choice;
  const head = text.match(/Choose (?:either )?(.*?)(?: as your tier \d ability\.|$)/);
  const after = text.match(/as your tier \d ability\.\s*(.*)$/);
  const entry = {raw: norm(head ? head[1] : ""), extra: after ? after[1].trim() : ""};
  st.focus.choices[tier] = entry;
  Object.assign(st, {lastChoice: entry, choice: null, ability: null});
}

function tierChoice(st, text) {
  // An ability line that follows an unfinished choice ends the choice, so it cannot swallow abilities.
  if (st.choice && (ABILITY.test(text) || ABILITY_OPEN.test(text))) closeChoice(st);
  if (!st.choice) {
    if (!/^Ability Choice\./.test(text)) return;
    st.choice = {text: "", tier: st.tier};
  }
  st.choice.text = `${st.choice.text} ${text}`.trim();
  if (/as your tier \d ability\./.test(st.choice.text)) closeChoice(st);
}

/**
 * "Choose either A or B" -> [A, B]. Names can hold " or " ("Greater Enhanced Might or Speed"), so
 * pieces join back up when the joined name is a known ability.
 */
export function resolveChoice(raw, known) {
  const pieces = raw
    .split(/\s+or\s+|,\s*/)
    .map(norm)
    .filter(Boolean);
  const names = [];
  for (let i = 0; i < pieces.length;) {
    let take = 1;
    for (let j = pieces.length; j > i + 1; j--) {
      if (known.has(pieces.slice(i, j).join(" or "))) {
        take = j - i;
        break;
      }
    }
    names.push(pieces.slice(i, i + take).join(" or "));
    i += take;
  }
  return names;
}

function tierLine(st, text) {
  if (st.choice || /^Ability Choice\./.test(text)) return tierChoice(st, text);
  if (abilityLine(st, text, st.focus.name, st.tier, st.focus)) return;
  if (text === "Supernatural ability." && st.closed) st.closed.parts.push(text);
  else if (st.lastChoice) st.lastChoice.extra = `${st.lastChoice.extra} ${text}`.trim();
}

function addText(focus, key, text) {
  if (key === "conn") {
    const item = text.match(/^\d\.\s+(.*)$/);
    if (item) return focus.connItems.push(item[1]);
    if (focus.connItems.length) {
      focus.connItems[focus.connItems.length - 1] += ` ${text}`;
      return;
    }
  }
  focus.sections[key].push(text);
}

function focusLine(st, text) {
  const focus = st.focus;
  const tier = text.match(TIER);
  if (tier) {
    Object.assign(st, {
      mode: "tier",
      tier: Number(tier[1]),
      ability: null,
      choice: null,
      lastChoice: null,
      pending: null
    });
    return;
  }
  if (st.mode === "tier") return tierLine(st, text);
  const label = text.match(LABEL);
  if (label) {
    st.ability = null;
    st.mode = LABEL_KEY[label[1]];
    if (label[2]) addText(focus, st.mode, label[2]);
    return;
  }
  // A costed ability can sit in the text of a section (an alternative to a tier ability).
  const header = text.match(ABILITY);
  if (header?.[2] && isAbilityName(header[1].trim())) {
    openAbility(st, header, focus.name, null, null);
    return;
  }
  if (!continueAbility(st, text)) addText(focus, st.mode, text);
}

/** Lines in the Avatar intro: the intro text, the requirement bullets, then feeding. */
function avatarIntro(st, text, x) {
  if (x < 100 || /^[“"\u2014]/.test(text)) return; // the pull quote
  if (text.startsWith("To become an Avatar, a character must meet")) {
    st.part = "reqs";
    return;
  }
  if (text.startsWith("Avatars must")) st.part = "feed";
  if (st.part === "reqs") {
    const bullet = text.match(/^•\s*(.*)$/);
    if (bullet) st.reqs.push(bullet[1]);
    else if (st.reqs.length) st.reqs[st.reqs.length - 1] += ` ${text}`;
    return;
  }
  if (st.part === "feed") st.feed.push(text);
  else st.intro.push(text);
}

function avatarPower(st, text) {
  if (st.avatar === "powers" && text.startsWith("Avatars also have a power")) {
    Object.assign(st, {avatar: "ignore", ability: null, pending: null});
    return;
  }
  if (text.startsWith("Choose one ability or customize")) return;
  if (!st.ability && /^[“"]/.test(text)) return;
  if (text === "Supernatural ability." && st.closed) return st.closed.parts.push(text);
  abilityLine(st, text, AVATAR_FOLDER, null, st.avatar === "entity" ? st.entity : null);
}

/**
 * Margin notes: a GM intrusion note runs down the margin in lines about 10 points apart. A gap
 * that big, or a page reference, ends it. Other notes (Leads' "Basic Follower" note) are skipped.
 */
function handleMargin(st, text, y) {
  if (st.gm && Math.abs(st.gmY - y) > 20) st.gm = false;
  if (/\bpage \d+\)?\.?$/i.test(text)) {
    st.gm = false;
    return;
  }
  const label = text.match(/^GM intrusions?:\s*(.*)$/i);
  if (label && st.focus) {
    Object.assign(st, {gm: true, gmY: y});
    if (label[1]) st.focus.sections.gm.push(label[1]);
    return;
  }
  if (st.gm && st.focus) {
    st.gmY = y;
    st.focus.sections.gm.push(text);
  }
}

function handleMain(st, text, x) {
  // Headings are printed in capitals. "Avatars" in a sidebar sentence is not the AVATARS heading.
  const up = text === text.toUpperCase() ? text : "";
  if (st.introCapture) {
    if (TIER.test(text) || up === "AVATARS") st.introCapture = false;
    else {
      st.intro.push(text);
      return;
    }
  }
  if (text.startsWith("The Entities sometimes grant")) {
    st.introCapture = true;
    st.intro.push(text);
    return;
  }
  if (up === "AVATARS") return startAvatarIntro(st);
  const focusName = st.focusNames.find((name) => name.toUpperCase() === up && up);
  if (focusName) return startFocus(st, focusName);
  const entity = st.entityNames.find((name) => name.toUpperCase() === up && up);
  if (entity) return startEntity(st, entity);
  if (up === "POWERS OF AN AVATAR") return startPowers(st);
  if (isCaps(text)) {
    Object.assign(st, {ability: null, pending: null});
    if (st.avatar) st.avatar = "ignore";
    else st.mode = st.focus ? "extra" : "none";
    return;
  }
  if (st.avatar === "intro") return avatarIntro(st, text, x);
  if (st.avatar === "powers" || st.avatar === "entity" || st.avatar === "ignore") {
    if (st.avatar !== "ignore") avatarPower(st, text);
    return;
  }
  if (st.focus) focusLine(st, text);
}

/** Reads chapter 4 into focuses, abilities, and Entities. */
export async function readFoci(corpus) {
  const st = newState();
  Object.assign(st, nameLists(await readHeadings(corpus)));
  for (let page = FOCI_PAGES[0]; page <= FOCI_PAGES[1]; page++) {
    st.gm = false;
    for (const line of await corpus.page(FOCI_BOOK, page, "stream")) {
      const text = line.text.replace(/\s+/g, " ").trim();
      if (!text) continue;
      if (line.x < 60 || line.x >= 440) handleMargin(st, text, line.y);
      else handleMain(st, text, line.x);
    }
  }
  return st;
}

function abilityHtml(ability) {
  let body = flow(ability.parts);
  const tails = [];
  for (let found = true; found;) {
    found = false;
    for (const tail of TAILS) {
      if (body === tail || body.endsWith(` ${tail}`)) {
        tails.unshift(tail);
        body = body.slice(0, -tail.length).trim();
        found = true;
      }
    }
  }
  let html = "";
  if (ability.cost) html += `<p><strong>Cost:</strong> ${escapeHtml(ability.cost)}.</p>`;
  if (body) html += para(body);
  for (const tail of tails) {
    html += tail.startsWith("Supernatural") ? `<p><em>${escapeHtml(tail)}</em></p>` : para(tail);
  }
  return html;
}

/** Cost text -> basic.cost and basic.pool. Abilities with no cost use the base system's "Pool". */
function costFields(cost) {
  if (!cost) return {cost: 0, pool: "Pool"};
  const pool = cost.match(/Intellect|Might|Speed/)[0];
  return {cost: Number.parseInt(cost, 10), pool};
}

async function abilityItem(ability, id, folder, sort) {
  const {cost, pool} = costFields(ability.cost);
  const item = cypherItem({
    id,
    name: ability.name,
    type: "ability",
    description: abilityHtml(ability),
    sort,
    basic: {cost, pool},
    settings: {
      general: {sorting: "Ability", spellTier: "low", unmaskedForm: "Mask"},
      rollButton: rollButton(pool, "Practiced")
    }
  });
  item.folder = folder;
  return item;
}

function folderDoc(name, id, type, sort) {
  return {_id: id, name, type, folder: null, sorting: "a", color: null, description: "", sort, flags: {}};
}

const orList = (items) =>
  items.length <= 2 ? items.join(" or ") : `${items.slice(0, -1).join(", ")}, or ${items.at(-1)}`;

function fociHtml(focus, registry, entries) {
  const link = (name) => {
    const entry = entries.get(`${focus.name}|${name}`) ?? registry.find("focus-abilities", name);
    return entry ? registry.uuid(entry) : escapeHtml(name);
  };
  const s = focus.sections;
  let html = para(flow(s.body));
  html += `<p><strong>Connection:</strong> ${escapeHtml(flow(s.conn))}</p>`;
  html += `<ol>${focus.connItems.map((item) => `<li><p>${escapeHtml(item)}</p></li>`).join("")}</ol>`;
  const labelled = [
    ["Additional Equipment", s.equip],
    ["Minor Effect Suggestion", s.minor],
    ["Major Effect Suggestion", s.major],
    ["GM Intrusions", s.gm]
  ];
  for (const [label, lines] of labelled) {
    if (lines.length) html += `<p><strong>${label}:</strong> ${escapeHtml(flow(lines))}</p>`;
  }
  html += "<p><strong>Abilities by tier:</strong></p><ul>";
  for (let tier = 1; tier <= 6; tier++) {
    const names = [...new Set(focus.refs.filter((ref) => ref.tier === tier).map((ref) => ref.name))];
    const choice = focus.choices[tier];
    let body;
    if (choice) {
      const others = names.filter((name) => !choice.names.includes(name));
      body = `Choose ${orList(choice.names.map(link))}`;
      if (others.length) body += `, plus ${others.map(link).join(", ")}`;
      body += ".";
      if (choice.extra) body += ` ${escapeHtml(choice.extra)}`;
    } else {
      body = names.map(link).join(", ");
    }
    if (body) html += `<li><p><strong>Tier ${tier}:</strong> ${body}</p></li>`;
  }
  html += "</ul>";
  for (const text of s.extra) html += para(text);
  return html;
}

function avatarHtml(entity, st, registry, entries) {
  const link = (name) => {
    const entry = entries.get(`${AVATAR_FOLDER}|${name}`) ?? registry.find("focus-abilities", name);
    return entry ? registry.uuid(entry) : escapeHtml(name);
  };
  const names = [...new Set(entity.refs.map((ref) => ref.name))];
  const senses = ["Sense Avatar", "Sense Supernatural Activity"].map(link);
  let html = para(flow(st.intro));
  html += para(
    `"Serves as an Avatar" is an extra focus added on top of the character's normal focus. This one is for an Avatar of ${entity.name}.`
  );
  html += `<p><strong>Requirements:</strong></p><ul>${st.reqs.map((req) => `<li><p>${escapeHtml(req)}</p></li>`).join("")}</ul>`;
  html += `<p><strong>Feeding:</strong> ${escapeHtml(flow(st.feed))}</p>`;
  html += `<p><strong>All Avatars gain:</strong> ${senses.join(" and ")}.</p>`;
  html += `<p><strong>${escapeHtml(entity.name)} power:</strong> Choose one of ${orList(names.map(link))}, or customize one with the GM.</p>`;
  html += para(AVATAR_NOTE);
  return html;
}

/**
 * @param {import("./corpus.mjs").Corpus} corpus
 * @param {import("./docs.mjs").Registry} registry
 */
export async function parseFoci(corpus, registry) {
  const st = await readFoci(corpus);

  // Abilities first: the foci and Avatars link to them.
  // Abilities first: the foci and Avatars link to them. The first copy of a name takes the plain
  // name id (what the registry expects); a repeat in another focus gets a focus-scoped id.
  const entries = new Map();
  const byGroup = new Map([...st.focusNames, AVATAR_FOLDER].map((group) => [group, []]));
  for (const ability of st.abilities) {
    if (!byGroup.has(ability.group)) byGroup.set(ability.group, []);
    byGroup.get(ability.group).push(ability);
  }
  const firstNames = new Set();
  const abilityFolders = [];
  const abilityDocs = [];
  let folderSort = 0;
  for (const [group, abilities] of byGroup) {
    if (!abilities.length) continue;
    folderSort += 100;
    const folderId = await idFor(`focus-abilities|folder|${group}`);
    abilityFolders.push(folderDoc(group, folderId, "Item", group === AVATAR_FOLDER ? 100000 : folderSort));
    let order = 0;
    for (const ability of abilities) {
      const first = !firstNames.has(ability.name);
      firstNames.add(ability.name);
      const id = await idFor(first ? `focus-abilities|${ability.name}` : `focus-abilities|${group}|${ability.name}`);
      const entry = {pack: "focus-abilities", name: ability.name, id, type: "Item"};
      entries.set(`${group}|${ability.name}`, entry);
      if (first) await registry.add("focus-abilities", ability.name, "Item");
      abilityDocs.push(await abilityItem(ability, id, folderId, (order += 100)));
    }
  }

  // Each focus's choices resolve against the abilities of its own folder.
  for (const focus of st.focuses) {
    const known = new Set(st.abilities.filter((a) => a.group === focus.name).map((a) => a.name));
    for (const choice of Object.values(focus.choices)) choice.names = resolveChoice(choice.raw, known);
  }

  const fociDocs = [];
  for (const focus of st.focuses) {
    const sort = (st.focusNames.indexOf(focus.name) + 1) * 100;
    fociDocs.push(await journalDoc("foci", focus.name, fociHtml(focus, registry, entries), {sort}));
  }

  const avatarFolderId = await idFor(`foci|folder|${AVATAR_FOLDER_NAME}`);
  const avatarDocs = [];
  for (const entity of st.entities) {
    const name = `${AVATAR_FOCUS}: ${entity.name}`;
    const sort = (st.entityNames.indexOf(entity.name) + 1) * 100;
    avatarDocs.push(
      await journalDoc("foci", name, avatarHtml(entity, st, registry, entries), {sort, folder: avatarFolderId})
    );
  }
  for (const doc of [...fociDocs, ...avatarDocs]) await registry.add("foci", doc.name, "JournalEntry");

  return {
    foci: {
      folders: [folderDoc(AVATAR_FOLDER_NAME, avatarFolderId, "JournalEntry", 100000)],
      docs: [...fociDocs, ...avatarDocs]
    },
    "focus-abilities": {folders: abilityFolders, docs: abilityDocs}
  };
}
