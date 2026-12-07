/** Heading-based sections: a heading line starts a section, and the lines after it belong to it. */

/** "NO-NONSENSE" -> "No-Nonsense", "ANOTHER TWIST" -> "Another Twist" */
export function titleCase(text) {
  return text.toLowerCase().replace(/(^|[\s-])([a-z])/g, (_m, pre, ch) => pre + ch.toUpperCase());
}

/**
 * Splits lines into sections. `match(text)` returns null for body lines or an object with
 * the heading's data (e.g. {name}) for a heading line.
 */
export function sectionsBy(lines, match) {
  const sections = [];
  for (const line of lines) {
    const heading = match(line.text);
    if (heading) sections.push({...heading, lines: []});
    else if (sections.length) sections.at(-1).lines.push(line);
  }
  return sections;
}
