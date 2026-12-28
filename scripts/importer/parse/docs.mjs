/**
 * Document helpers shared by the parsers: stable ids, HTML fragments, journal entries, and
 * @UUID links between packs. Ids are derived from pack and name, so re-running the import keeps
 * ids, and links between documents resolve without a lookup table saved anywhere.
 */

const encoder = new TextEncoder();

/** Foundry-style 16 character id from a seed. Same seed, same id. */
export async function idFor(seed) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(`magnus-archives|${seed}`));
  const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return hex.slice(0, 16);
}

export const escapeHtml = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Word-wrapped body lines -> one paragraph string. A line ending in an em dash joins with no space. */
export function joinLines(lines) {
  return lines
    .map((line) => line.text.trim())
    .filter(Boolean)
    .reduce((acc, text) => (acc && !acc.endsWith("\u2014") ? `${acc} ${text}` : `${acc}${text}`), "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Escapes text and wraps it as a paragraph. */
export const para = (text) => `<p>${escapeHtml(text)}</p>`;

/**
 * Builds the @UUID link for a document in this module's pack. Names must already be registered.
 * @param {Registry} registry
 */
export class Registry {
  constructor(moduleId) {
    this.moduleId = moduleId;
    this.byName = new Map();
  }

  /**
   * Registers a document in a pack so later parsers can link it. The id defaults to the one
   * derived from pack and name; pass `id` for a document seeded otherwise (an extra book's).
   */
  async add(pack, name, type = "Item", id = null) {
    id ??= await idFor(`${pack}|${name}`);
    const entry = {pack, name, id, type};
    this.byName.set(`${pack}|${name.toLowerCase()}`, entry);
    return entry;
  }

  find(pack, name) {
    return this.byName.get(`${pack}|${name.toLowerCase()}`) ?? null;
  }

  uuid(entry, label = entry.name) {
    const doc = entry.type === "JournalEntry" ? "JournalEntry" : "Item";
    return `@UUID[Compendium.${this.moduleId}.${entry.pack}.${doc}.${entry.id}]{${label}}`;
  }

  /**
   * Links skill names that follow one of `cues` ("trained in", "inability in") to their document.
   * Case-insensitive, so "trained in tracking" links the Tracking skill. Longest names win.
   */
  linkAfter(text, pack, names, cues = ["trained in", "inability in"]) {
    const sorted = [...names].sort((a, b) => b.length - a.length);
    let out = text;
    for (const name of sorted) {
      const entry = this.find(pack, name);
      if (!entry) continue;
      const cue = `((?:${cues.map(escapeRegExp).join("|")}) )`;
      const re = new RegExp(`${cue}${escapeRegExp(name)}(?![\\w}])`, "gi");
      out = out.replace(re, (_m, pre) => `${pre}${this.uuid(entry, name)}`);
    }
    return out;
  }
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** A JournalEntry with one text page, shaped like the rest of the module's journal packs. */
export async function journalDoc(pack, name, html, {sort = 0, folder = null} = {}) {
  const id = await idFor(`${pack}|${name}`);
  return {
    _id: id,
    name,
    folder,
    sort,
    ownership: {default: 0},
    flags: {},
    pages: [
      {
        _id: id,
        name,
        type: "text",
        title: {show: true, level: 1},
        text: {format: 1, content: html},
        sort: 0,
        ownership: {default: -1},
        flags: {}
      }
    ]
  };
}
