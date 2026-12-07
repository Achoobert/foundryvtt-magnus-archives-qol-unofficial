/**
 * Compares parsed documents with the YAML source (the expected output). Wording is normalized,
 * so curly quotes, tags, and @UUID links compare by their visible text, not by document id.
 */

const keyOf = (name) => name.toLowerCase().replace(/[\u2018\u2019\u2032']/g, "");

const ENTITIES = {amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " "};

/** Visible text of an HTML fragment, normalized for comparison. */
export function plainText(html = "") {
  return String(html)
    .replace(/@UUID\[[^\]]*\]\{([^}]*)\}/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(\w+);/g, (m, e) => ENTITIES[e] ?? m)
    .replace(/[‘’′]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

/** Share of words the two texts have in common (multiset overlap / longer length). */
export function wordOverlap(a, b) {
  const wa = plainText(a).toLowerCase().split(/\s+/).filter(Boolean);
  const wb = plainText(b).toLowerCase().split(/\s+/).filter(Boolean);
  if (!wa.length && !wb.length) return 1;
  const counts = new Map();
  for (const w of wb) counts.set(w, (counts.get(w) ?? 0) + 1);
  let same = 0;
  for (const w of wa) {
    const n = counts.get(w) ?? 0;
    if (n > 0) {
      same++;
      counts.set(w, n - 1);
    }
  }
  return same / Math.max(wa.length, wb.length);
}

/** The text a document carries: its journal page, or its system description. */
export function docText(doc) {
  if (doc.pages) return doc.pages[0]?.text?.content ?? "";
  return doc.system?.description ?? "";
}


/**
 * Compares parsed docs to YAML docs by name. Names can repeat (the same ability in several
 * types or tiers), so each parsed doc takes the next unmatched YAML doc of that name, in order.
 * Returns one report row per parsed doc, plus one per YAML doc left over.
 */
export function compareDocs(parsed, expected) {
  const queues = new Map();
  for (const doc of expected) {
    const key = keyOf(doc.name);
    if (!queues.has(key)) queues.set(key, []);
    queues.get(key).push(doc);
  }
  const rows = [];
  for (const doc of parsed) {
    const queue = queues.get(keyOf(doc.name));
    const exp = queue?.shift();
    if (!exp) {
      rows.push({name: doc.name, status: "extra"});
      continue;
    }
    const overlap = wordOverlap(docText(doc), docText(exp));
    const typeOk = (doc.type ?? null) === (exp.type ?? null);
    const basicOk = JSON.stringify(doc.system?.basic ?? null) === JSON.stringify(exp.system?.basic ?? null);
    rows.push({name: doc.name, status: "matched", overlap, typeOk, basicOk});
  }
  for (const queue of queues.values()) for (const doc of queue) rows.push({name: doc.name, status: "missing"});
  return rows;
}

export function summarize(rows) {
  const matched = rows.filter((r) => r.status === "matched");
  const avg = matched.length ? matched.reduce((s, r) => s + r.overlap, 0) / matched.length : 0;
  return {
    matched: matched.length,
    missing: rows.filter((r) => r.status === "missing").map((r) => r.name),
    extra: rows.filter((r) => r.status === "extra").map((r) => r.name),
    avgWordOverlap: Number(avg.toFixed(3)),
    typeMismatch: matched.filter((r) => !r.typeOk).length,
    basicMismatch: matched.filter((r) => !r.basicOk).length
  };
}
