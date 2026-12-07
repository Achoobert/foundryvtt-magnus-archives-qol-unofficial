/**
 * Turns a pdf.js text layer into reading-order lines. Two-column pages are split at the gutter
 * (the widest empty vertical band near the middle of the page), so each column reads top to bottom.
 * Web APIs only: runs in the browser (unlock) and in Node (tests).
 */

const Y_TOLERANCE = 2;

/** Items as {str, x, y, right, top} in PDF units, empty strings dropped. */
function toBoxes(items) {
  return items
    .filter((item) => item.str && item.str.trim())
    .map((item) => ({
      str: item.str,
      x: item.transform[4],
      y: item.transform[5],
      right: item.transform[4] + item.width,
      height: Math.abs(item.height) || Math.abs(item.transform[3]) || 10
    }));
}

/**
 * The x position of the gutter, or null for a single-column page. A gutter is an x that no
 * item crosses, between 30% and 70% of the page width, and both sides hold real text.
 */
export function findGutter(boxes, width) {
  const body = boxes.filter((b) => b.right - b.x < width * 0.6);
  if (body.length < 20) return null;
  const lo = width * 0.3;
  const hi = width * 0.7;
  const covered = new Uint8Array(Math.ceil(width) + 1);
  for (const b of body) {
    for (let x = Math.max(0, Math.floor(b.x)); x <= Math.min(width, Math.ceil(b.right)); x++) covered[x] = 1;
  }
  let best = null;
  let runStart = -1;
  for (let x = Math.floor(lo); x <= Math.ceil(hi) + 1; x++) {
    const free = x <= hi && !covered[x];
    if (free && runStart < 0) runStart = x;
    if (!free && runStart >= 0) {
      const len = x - runStart;
      const mid = (runStart + x) / 2;
      if (
        len >= 6 &&
        (!best || len > best.len || (len === best.len && Math.abs(mid - width / 2) < Math.abs(best.mid - width / 2)))
      ) {
        best = {len, mid};
      }
      runStart = -1;
    }
  }
  return best ? best.mid : null;
}

/** Joins one row of boxes (sorted by x) into text, adding a space where there is a visible gap. */
function joinRow(row) {
  let text = "";
  let prev = null;
  for (const b of row) {
    if (prev) {
      const gap = b.x - prev.right;
      const needsSpace = gap > 1.2 && !text.endsWith(" ") && !b.str.startsWith(" ");
      if (needsSpace) text += " ";
    }
    text += b.str;
    prev = b;
  }
  return text.replace(/\s+/g, " ").trim();
}

/**
 * A row's text split where the layout leaves a wide horizontal gap (table columns):
 * [{x, text}] left to right. Lets a table parser tell a name from its notes by x.
 */
function splitParts(row) {
  const parts = [];
  let current = null;
  for (const b of row) {
    if (current && b.x - current.right <= 12) {
      current.text += (current.text.endsWith(" ") || b.str.startsWith(" ") ? "" : " ") + b.str;
      current.right = b.right;
    } else {
      current = {x: b.x, right: b.right, text: b.str};
      parts.push(current);
    }
  }
  return parts.map(({x, text}) => ({x, text: text.replace(/\s+/g, " ").trim()}));
}

/**
 * Reading-order lines for one page: [{text, column: "left" | "right" | "full", y}].
 * Full-width lines (headings, rules, anything crossing the gutter) break the columns.
 */
export function pageLines(textContent, viewport) {
  const width = viewport.width;
  const boxes = toBoxes(textContent.items);
  const gutter = findGutter(boxes, width);

  const rows = new Map();
  for (const b of boxes) {
    let column = "full";
    if (gutter !== null) {
      if (b.x < gutter && b.right > gutter) column = "full";
      else column = b.x < gutter ? "left" : "right";
    }
    const yKey = Math.round(b.y / Y_TOLERANCE);
    const key = `${column}:${yKey}`;
    if (!rows.has(key)) rows.set(key, {column, y: b.y, boxes: []});
    rows.get(key).boxes.push(b);
  }

  const lines = [...rows.values()].map((row) => {
    const sorted = row.boxes.sort((a, b) => a.x - b.x);
    return {
      column: row.column,
      y: row.y,
      text: joinRow(sorted),
      x: Math.min(...row.boxes.map((b) => b.x)),
      parts: splitParts(sorted)
    };
  });
  // Top to bottom; at the same height the left column comes first.
  lines.sort((a, b) => b.y - a.y || a.x - b.x);

  if (gutter === null) return lines.map(({y, text, x, parts}) => ({column: "full", y, text, x, parts}));

  const out = [];
  let left = [];
  let right = [];
  const flush = () => {
    out.push(...left, ...right);
    left = [];
    right = [];
  };
  for (const line of lines) {
    if (line.column === "full") {
      flush();
      out.push({column: "full", y: line.y, text: line.text, x: line.x, parts: line.parts});
    } else if (line.column === "left")
      left.push({column: "left", y: line.y, text: line.text, x: line.x, parts: line.parts});
    else right.push({column: "right", y: line.y, text: line.text, x: line.x, parts: line.parts});
  }
  flush();
  return out.filter((line) => line.text);
}

/**
 * Lines in content-stream order, for pages whose text is laid out as blocks that the geometric
 * split above can't untangle (sidebars that wrap around body text). Consecutive items on the same
 * baseline make one line; a jump in x starts a new word.
 */
export function streamLines(textContent) {
  const lines = [];
  let current = null;
  for (const item of textContent.items) {
    if (!item.str) continue;
    const y = item.transform[5];
    const x = item.transform[4];
    // A new line starts on a new baseline, or when the next item jumps across the page (another block).
    const gap = current?.prev ? x - current.prev.right : 0;
    if (!current || Math.abs(current.y - y) > 1.5 || gap > 12 || gap < -2) {
      current = {column: "full", y, x, text: "", prev: null};
      lines.push(current);
    }
    const needsSpace = current.prev && !current.text.endsWith(" ") && !item.str.startsWith(" ");
    if (needsSpace && gap > 1.2) current.text += " ";
    current.text += item.str;
    current.prev = {right: x + item.width};
  }
  return lines
    .map((line) => ({column: "full", y: line.y, x: line.x, text: line.text.replace(/\s+/g, " ").trim()}))
    .filter((line) => line.text);
}
