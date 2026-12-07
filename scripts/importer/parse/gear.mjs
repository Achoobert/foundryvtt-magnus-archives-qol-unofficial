/**
 * Equipment and weapons (chapter 5, PDF pages 104-106): the price-category tables. Each table
 * has a "Name | Notes" layout; a weapon table row becomes a weapon, everything else equipment.
 * Weapon damage and range come from the weapon categories and notes of the chapter (p100-101).
 */
import {cypherItem, rollButton} from "./system.mjs";
import {idFor, escapeHtml} from "./docs.mjs";

export const GEAR_PAGES = [104, 106];

const PRICE_HEADINGS = [
  [/^INEXPENSIVE ITEMS$/, "Inexpensive"],
  [/^MODERATELY PRICED ITEMS(?: \(CONTINUED\))?$/, "Moderate"],
  [/^EXPENSIVE ITEMS$/, "Expensive"],
  [/^VERY EXPENSIVE ITEMS$/, "Very expensive"],
  [/^EXORBITANT ITEMS$/, "Exorbitant"],
  [/^PRICELESS ITEMS$/, "Priceless"]
];

/** Damage by weapon class, from the weapon damage table (p100). */
const DAMAGE = {light: 2, medium: 4, heavy: 6};

/**
 * Weapons whose table row has no class in its notes. The book names them in its class lists (p102):
 * "Heavy weapons are rifles, regular shotguns, large-caliber handguns, katanas, and so on."
 */
const CLASS_BY_NAME = {Katana: "heavy"};

/** Derives the weapon's class, damage, range, and pool from its table notes. */
export function weaponStats(name, notes) {
  const cls = notes.match(/\b(light|medium|heavy) weapon\b/i)?.[1]?.toLowerCase() ?? CLASS_BY_NAME[name] ?? "light";
  // The yml's range steps are Immediate, Short, Long, or a distance. A "medium range" weapon is Short.
  const rangeText = notes.match(/\b(\d[\d,]* ?-?foot \(\d+ m\)) range\b/i);
  const band =
    notes.match(/\b(immediate|short|long) range\b/i)?.[1] ?? (/\bmedium range\b/i.test(notes) ? "short" : null);
  const rangeLabel = rangeText
    ? rangeText[1].replace(/-foot/, " feet")
    : band
      ? band.charAt(0).toUpperCase() + band.slice(1)
      : "Immediate";
  const ranged = /\brange\b/i.test(notes) || /rapid-fire/i.test(notes);
  const rapid = /rapid-fire/i.test(notes);
  // Notes the book gives beyond the class and range (e.g. "hinders target's tasks") stay as text.
  const rest = notes
    .replace(/\b(light|medium|heavy) weapon\b/gi, "")
    .replace(/\b(immediate|short|long) range\b/gi, "")
    .replace(/\b\d[\d,]* ?-?foot \(\d+ m\) range\b/gi, "")
    .replace(/\brapid-fire weapon\b/gi, "")
    .replace(/\s+/g, " ")
    .replace(/^[\s,]+|[\s,]+$/g, "")
    .trim();
  return {
    weaponType: `${cls} weapon`,
    damage: DAMAGE[cls] ?? 2,
    range: rangeLabel,
    ranged,
    rapid,
    pool: ranged ? "Speed" : "Might",
    rest
  };
}

/** "(prone to breaking)" -> "Prone to breaking." */
export function sentence(text) {
  const bare = text.replace(/^\((.*)\)$/, "$1").trim();
  const cap = bare.charAt(0).toUpperCase() + bare.slice(1);
  return /[.!?]$/.test(cap) ? cap : `${cap}.`;
}

/**
 * Rows the PDF text layer merges into one line (the name runs straight into its notes, with no
 * gap to split on). Listed here so the split is explicit.
 */
const MERGED_ROWS = {
  "Camera designed to be concealed Transmits over wifi": {
    name: "Camera designed to be concealed",
    notes: "Transmits over wifi"
  }
};

/** Level in the notes ("Level 5 or 6") -> the first number; the base default is 4. */
export const gearLevel = (notes) => notes.match(/\bLevel (\d+)/)?.[1] ?? "4";

/** Reads the price tables into rows: {section, price, kind, name, notes}. */
export function parseGearRows(lines) {
  const rows = [];
  let price = null;
  let kind = null;
  let colX = null;
  for (const line of lines) {
    const heading = PRICE_HEADINGS.find(([re]) => re.test(line.text));
    if (heading) {
      price = heading[1];
      kind = null;
      continue;
    }
    if (!price || !line.parts?.length) continue;
    // Table header: "Weapons | Notes" or "Other Items | Notes". Its second column sets the notes x.
    if (line.parts.length === 2 && line.parts[1].text === "Notes") {
      kind = line.parts[0].text === "Weapons" ? "weapon" : "other";
      colX = line.parts[1].x;
      continue;
    }
    if (!kind) continue;
    const first = line.parts[0];
    if (first.x > colX + 3) continue; // margin box beside the table, not a row
    if (first.x >= colX - 3) {
      // Notes continued on the next line of the last row.
      const last = rows.at(-1);
      if (last && last.kind === kind) last.notes = `${last.notes} ${line.text}`.trim();
      continue;
    }
    if (line.parts.length === 1 && MERGED_ROWS[line.text]) {
      rows.push({section: price, kind, ...MERGED_ROWS[line.text]});
      continue;
    }
    const name = line.parts
      .filter((p) => p.x < colX - 3)
      .map((p) => p.text)
      .join(" ");
    const notes = line.parts
      .filter((p) => p.x >= colX - 3)
      .map((p) => p.text)
      .join(" ");
    const last = rows.at(-1);
    if (!notes && last && last.kind === kind && /^[a-z]/.test(name)) {
      // A long name wrapped onto a second line ("Microphone designed to be" / "concealed").
      last.name = `${last.name} ${name}`;
      continue;
    }
    rows.push({section: price, kind, name, notes});
  }
  return rows;
}

/** Row -> {pack, doc fields} */
export function gearDocFields(row) {
  if (row.kind === "weapon" && !/ammo/i.test(row.name)) return {pack: "weapons-and-armors", ...weaponFields(row)};
  return {pack: "equipment", ...equipmentFields(row)};
}

function equipmentFields(row) {
  const desc = `<p><strong>Price:</strong> ${row.section}</p>${row.notes ? `<p>${escapeHtml(row.notes)}</p>` : ""}`;
  return {
    type: "equipment",
    description: desc,
    basic: {level: gearLevel(row.notes), quantity: 1},
    settings: {general: {sorting: "Equipment"}}
  };
}

function weaponFields(row) {
  const s = weaponStats(row.name, row.notes);
  return {
    type: "attack",
    description: s.rest ? `<p>${escapeHtml(sentence(s.rest))}</p>` : "",
    basic: {
      type: s.weaponType,
      damage: s.damage,
      modifier: "eased",
      steps: 0,
      range: s.range,
      notes: s.ranged ? (s.rapid ? "Ranged, rapid fire" : "Ranged") : "Melee",
      skillRating: "Practiced"
    },
    pool: s.pool,
    damage: s.damage
  };
}

export async function parseGear(corpus, book) {
  const lines = await corpus.lines(book, GEAR_PAGES[0], GEAR_PAGES[1]);
  const rows = parseGearRows(lines);
  const packs = {equipment: [], "weapons-and-armors": []};
  let sort = 0;
  for (const row of rows) {
    const fields = gearDocFields(row);
    const id = await idFor(`${fields.pack}|${row.name}`);
    sort += 100;
    const common = {id, name: row.name, sort, description: fields.description, flags: {}};
    if (fields.pack === "equipment") {
      packs.equipment.push(cypherItem({...common, type: "equipment", basic: fields.basic, settings: fields.settings}));
    } else {
      const settings = {
        general: {unmaskedForm: "Mask"},
        rollButton: {...rollButton(fields.pool, "Practiced"), damage: fields.damage}
      };
      packs["weapons-and-armors"].push(cypherItem({...common, type: "attack", basic: fields.basic, settings}));
    }
  }
  return packs;
}
