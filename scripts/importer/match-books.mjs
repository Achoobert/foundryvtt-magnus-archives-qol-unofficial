/**
 * Matches opened PDFs to the books in books.json. Shared by the in-Foundry import and the Node
 * tests, so it must not touch Foundry or Node APIs.
 *
 * A book with a page count is matched by page count, so it does not matter which slot its file
 * was put in. A book with `numPages: null` (page count not known yet, see books.json) is matched
 * by the slot it was picked in, then by `fileHint` in the file name. Page-count books are matched
 * first, so a known book dropped in the wrong slot is never taken for an unknown one.
 *
 * @param {Array<{id: string, label: string, numPages: number|null, optional?: boolean, fileHint?: string}>} books
 * @param {Array<{pdf: {numPages: number}, name?: string, slot?: string|null}>} entries
 * @returns {{matched: Record<string, object>, missing: object[], skipped: object[]}}
 *   matched: book id -> entry. missing: required books with no file. skipped: optional books with no file.
 */
export function matchBooks(books, entries) {
  const matched = {};
  const used = new Set();
  const take = (book, entry) => {
    matched[book.id] = entry;
    used.add(entry);
  };

  for (const book of books.filter((b) => b.numPages != null)) {
    const entry = entries.find((e) => !used.has(e) && e.pdf.numPages === book.numPages);
    if (entry) take(book, entry);
  }
  for (const book of books.filter((b) => b.numPages == null)) {
    const free = entries.filter((e) => !used.has(e));
    const hint = book.fileHint?.toLowerCase();
    const entry =
      free.find((e) => e.slot === book.id) ?? (hint ? free.find((e) => e.name?.toLowerCase().includes(hint)) : null);
    if (entry) take(book, entry);
  }

  const unmatched = books.filter((b) => !matched[b.id]);
  return {
    matched,
    missing: unmatched.filter((b) => !b.optional),
    skipped: unmatched.filter((b) => b.optional)
  };
}
