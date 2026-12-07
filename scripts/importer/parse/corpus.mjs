/**
 * Reads the book PDFs as cleaned, reading-order lines. Page numbers and running headers are
 * dropped by position (top and bottom margins), so a parser only sees body text.
 */
import {pageLines, streamLines} from "../pdf/layout.mjs";

const HEADER_BAND = 60; // points from the top edge
const FOOTER_BAND = 45; // points from the bottom edge

export class Corpus {
  /** @param {Record<string, object>} pdfs book id -> pdf.js document */
  constructor(pdfs) {
    this.pdfs = pdfs;
    this.cache = new Map();
  }

  /**
   * Cleaned lines of one page (1-based) of a book. `order: "stream"` reads the content stream
   * instead of splitting columns by position (for sidebar-heavy pages).
   */
  async page(book, pageNumber, order = "geometric") {
    const key = `${book}:${pageNumber}:${order}`;
    if (!this.cache.has(key)) {
      const pdf = this.pdfs[book];
      if (!pdf) throw new Error(`No PDF for book "${book}".`);
      const page = await pdf.getPage(pageNumber);
      const viewport = page.getViewport({scale: 1});
      const content = await page.getTextContent();
      const raw = order === "stream" ? streamLines(content) : pageLines(content, viewport);
      const top = viewport.height - HEADER_BAND;
      this.cache.set(
        key,
        raw.filter((line) => {
          if (line.y > top || line.y < FOOTER_BAND) return false;
          return !/^\d{1,3}$/.test(line.text);
        })
      );
    }
    return this.cache.get(key);
  }

  /** Cleaned lines for pages from..to (inclusive), in reading order. */
  async lines(book, from, to = from, order = "geometric") {
    const out = [];
    for (let p = from; p <= to; p++) out.push(...(await this.page(book, p, order)));
    return out;
  }
}
