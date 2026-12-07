/**
 * Key derivation and blob crypto, shared by the browser (unlock) and Node (seal, tests).
 * Only Web APIs here: crypto.subtle, TextEncoder, Blob/Response, (De)CompressionStream.
 *
 * The key is the normalized text of a few fixed pages of each book. Each book also has a
 * public per-page check hash (books.json) so the UI can say which file is which. The check
 * and the key are hashed with different prefixes, so the public checks don't give away the key.
 */

export const MAGIC = "MAU1";
const SALT_BYTES = 16;
const IV_BYTES = 12;
const ITERATIONS = 250_000;
const HEADER_BYTES = MAGIC.length + SALT_BYTES + IV_BYTES;

const encoder = new TextEncoder();

/** Lowercase letters and digits only, so spacing, ligatures and hyphenation don't matter. */
export function normalize(text) {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/** Normalized text of one page (1-based) of a pdf.js document. */
export async function pageText(pdf, pageNumber) {
  const page = await pdf.getPage(pageNumber);
  const content = await page.getTextContent();
  return normalize(content.items.map((item) => item.str ?? "").join(""));
}

/** Normalized texts of a book's key pages, in the order books.json lists them. */
export async function bookTexts(pdf, book) {
  const texts = [];
  for (const page of book.pages) texts.push(await pageText(pdf, page));
  return texts;
}

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Public fingerprint of one page's text. */
export function checkHash(text) {
  return sha256Hex(`check|${text}`);
}

/** True when these page texts belong to `book` (page count and every page check match). */
export async function matchesBook(numPages, texts, book) {
  if (numPages !== book.numPages || texts.length !== book.check.length) return false;
  for (let i = 0; i < texts.length; i++) {
    if ((await checkHash(texts[i])) !== book.check[i]) return false;
  }
  return true;
}

/**
 * @param {string[][]} textsByBook page texts per book, in books.json order
 */
async function deriveKey(textsByBook, salt) {
  const secret = encoder.encode(`key|${textsByBook.map((texts) => texts.join("|")).join("||")}`);
  const material = await crypto.subtle.importKey("raw", secret, "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    {name: "PBKDF2", hash: "SHA-256", salt, iterations: ITERATIONS},
    material,
    {name: "AES-GCM", length: 256},
    false,
    ["encrypt", "decrypt"]
  );
}

async function pipe(bytes, stream) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
}

/** JSON value -> encrypted blob bytes. */
export async function seal(value, textsByBook) {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const key = await deriveKey(textsByBook, salt);
  const packed = await pipe(encoder.encode(JSON.stringify(value)), new CompressionStream("gzip"));
  const cipher = new Uint8Array(await crypto.subtle.encrypt({name: "AES-GCM", iv}, key, packed));
  const out = new Uint8Array(HEADER_BYTES + cipher.length);
  out.set(encoder.encode(MAGIC), 0);
  out.set(salt, MAGIC.length);
  out.set(iv, MAGIC.length + SALT_BYTES);
  out.set(cipher, HEADER_BYTES);
  return out;
}

/** Encrypted blob bytes -> JSON value. Throws if the texts are wrong. */
export async function unseal(blob, textsByBook) {
  const bytes = new Uint8Array(blob);
  if (new TextDecoder().decode(bytes.subarray(0, MAGIC.length)) !== MAGIC) {
    throw new Error("Content file is not a Magnus Archives sealed pack.");
  }
  const salt = bytes.subarray(MAGIC.length, MAGIC.length + SALT_BYTES);
  const iv = bytes.subarray(MAGIC.length + SALT_BYTES, HEADER_BYTES);
  const key = await deriveKey(textsByBook, salt);
  let packed;
  try {
    packed = await crypto.subtle.decrypt({name: "AES-GCM", iv}, key, bytes.subarray(HEADER_BYTES));
  } catch {
    throw new Error("These PDFs don't unlock the content. Use the unmodified official PDFs.");
  }
  const json = await pipe(new Uint8Array(packed), new DecompressionStream("gzip"));
  return JSON.parse(new TextDecoder().decode(json));
}
