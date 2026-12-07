/**
 * Descriptors (chapter 2, PDF pages 21-28). Each descriptor starts with its name in capitals and
 * has a short description, then "You gain the following characteristics:" and a list of labelled
 * lines: the trait (Brutish: +2 to ...), Skill, Suggested Second Skill, Suggested Inability.
 */
import {joinLines, journalDoc, para, escapeHtml} from "./docs.mjs";
import {sectionsBy, titleCase} from "./sections.mjs";

export const DESCRIPTOR_PAGES = [21, 28];
const HEADING = /^[A-Z][A-Z'’-]*(?: [A-Z][A-Z'’-]*)*$/;
const LABEL = /^([A-Z][A-Za-z' -]{1,40}):\s*(.*)$/;
const GAIN = "You gain the following characteristics:";

/** A descriptor heading: capitals only, not a chapter or part title. */
export function descriptorHeading(text) {
  if (!HEADING.test(text) || text.length < 4) return null;
  if (/^(CHAPTER|SKILL|INVESTIGATOR|CHARACTER|DESCRIPTOR)/.test(text)) return null;
  return {name: titleCase(text)};
}

/** Splits lines into descriptor sections: [{name, lines}] */
export function sectionsByHeading(lines) {
  return sectionsBy(lines, descriptorHeading);
}

/** One descriptor's lines -> {description, traits: [{label, text}]} */
export function parseDescriptorBody(lines) {
  const gainAt = lines.findIndex((line) => line.text.startsWith(GAIN));
  const descLines = gainAt < 0 ? lines : lines.slice(0, gainAt);
  const rest = gainAt < 0 ? [] : lines.slice(gainAt + 1);
  const traits = [];
  for (const line of rest) {
    const match = line.text.match(LABEL);
    if (match) {
      traits.push({label: match[1].trim(), text: match[2].trim()});
    } else if (traits.length) {
      traits.at(-1).text = `${traits.at(-1).text} ${line.text}`.trim();
    }
  }
  return {description: joinLines(descLines), traits};
}

/**
 * @param {import("./corpus.mjs").Corpus} corpus
 * @param {import("./docs.mjs").Registry} registry
 * @param {string} book
 */
export async function parseDescriptors(corpus, registry, book, skillNames) {
  const lines = await corpus.lines(book, DESCRIPTOR_PAGES[0], DESCRIPTOR_PAGES[1], "stream");
  const docs = [];
  for (const section of sectionsByHeading(lines)) {
    const {description, traits} = parseDescriptorBody(section.lines);
    // Chapter and part titles are capitals too; only a descriptor has a characteristics list.
    if (!traits.length) continue;
    const link = (text) => registry.linkAfter(escapeHtml(text), "skills", skillNames);
    let html = para(description);
    if (traits.length) {
      html += `<p><strong>${escapeHtml(GAIN)}</strong></p><ul>`;
      for (const t of traits) {
        html += `<li><p><strong>${escapeHtml(t.label)}:</strong> ${link(t.text)}</p></li>`;
      }
      html += "</ul>";
    }
    docs.push(await journalDoc("descriptors", section.name, html, {sort: docs.length * 1000 + 1000}));
  }
  return docs;
}
