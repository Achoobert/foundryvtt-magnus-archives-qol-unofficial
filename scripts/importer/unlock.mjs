/**
 * Import: the GM picks their PDFs, we read the book text in the browser, parse it into
 * documents and write them into world compendiums. Nothing is stored in the module.
 */
import {ART_DIR, MODULE_ID, PACK_PREFIX, SOURCE_MODULE_ID} from "../constants.mjs";
import {encodeImage, findImages, uploadImages} from "./images.mjs";
import {getPdfJs, loadPdfDocument} from "./pdf-loader.mjs";
import {matchBooks} from "./match-books.mjs";
import {Corpus} from "./parse/corpus.mjs";
import {parseMagnusArchives} from "./parse/index.mjs";

const route = (file) => foundry.utils.getRoute(`modules/${MODULE_ID}/${file}`);
const loc = (key, data) =>
  data ? game.i18n.format(`MAGNUS_PDF.${key}`, data) : game.i18n.localize(`MAGNUS_PDF.${key}`);

async function fetchJson(file) {
  const res = await fetch(route(file));
  if (!res.ok) throw new Error(`Could not load ${file} (${res.status}).`);
  return res.json();
}

/** Opens the file picker dialog, then unlocks. Resolves to the summary, or null if cancelled. */
export async function openUnlockDialog() {
  if (!game.user.isGM) return ui.notifications.warn(loc("Errors.GMOnly"));
  const books = await fetchJson("books.json");
  const slots = books
    .map(
      (b) => `
      <div class="form-group stacked">
        <label for="${MODULE_ID}-${b.id}">${foundry.utils.escapeHTML(b.label)}</label>
        <input type="file" id="${MODULE_ID}-${b.id}" name="pdf-${b.id}" accept="application/pdf"${b.optional ? "" : " required"}>
      </div>`
    )
    .join("");
  const files = await foundry.applications.api.DialogV2.prompt({
    id: `${MODULE_ID}-dialog`,
    window: {title: loc("Dialog.Title")},
    position: {width: 520},
    content: `
      <p>${loc("Dialog.Intro")}</p>
      ${slots}
      <p class="hint">${loc("Dialog.Privacy")}</p>`,
    ok: {
      label: loc("Dialog.Unlock"),
      icon: "fa-solid fa-key",
      // Books with a page count match by it, so a file in the wrong slot still works. The slot
      // is kept for books whose page count is not known yet (numPages: null in books.json).
      callback: (_event, button) =>
        books.flatMap((b) =>
          [...(button.form.elements[`pdf-${b.id}`]?.files ?? [])].map((file) => ({file, slot: b.id}))
        )
    },
    rejectClose: false
  });
  if (!files?.length) return null;
  try {
    return await unlockFromFiles(files);
  } catch (err) {
    console.error(`${MODULE_ID} |`, err);
    ui.notifications.error(err.message);
    return null;
  }
}

/** Encodes the images.json art found in one book's PDF. Misses are logged, not fatal. */
async function readBookImages(pdf, book, imageList) {
  const entries = imageList.filter((e) => e.book === book.id);
  if (!entries.length) return [];
  const {OPS} = await getPdfJs();
  const out = [];
  for (const {entry, image, error} of await findImages(pdf, entries, OPS)) {
    try {
      if (error) throw new Error(error);
      out.push({name: entry.name, blob: await encodeImage(image)});
    } catch (err) {
      console.warn(`${MODULE_ID} | Skipped art "${entry.name}": ${err.message}`);
    }
  }
  return out;
}

/**
 * Matches each book in books.json to one of the files (see match-books.mjs). Throws naming every
 * missing required book; optional books with no file are skipped. Returns the open pdf.js
 * documents by book id, plus the images.json art encoded while they are open.
 * @param {Array<File|{file: File, slot: string|null}>} files
 */
async function readBooks(files, books, imageList = []) {
  const docs = [];
  const pdfs = {};
  const images = [];
  try {
    for (const item of files) {
      const {file, slot = null} = item instanceof Blob ? {file: item} : item;
      try {
        docs.push({file, slot, name: file.name, pdf: await loadPdfDocument(file)});
      } catch (err) {
        throw new Error(loc("Errors.NotPdf", {name: file.name, error: err.message}));
      }
    }
    const {matched, missing, skipped} = matchBooks(books, docs);
    if (missing.length) throw new Error(loc("Errors.Missing", {books: missing.map((b) => b.label).join(", ")}));
    if (skipped.length)
      console.log(`${MODULE_ID} | Optional books not given: ${skipped.map((b) => b.label).join(", ")}`);
    for (const book of books) {
      const entry = matched[book.id];
      if (!entry) continue;
      pdfs[book.id] = entry.pdf;
      images.push(...(await readBookImages(entry.pdf, book, imageList)));
    }
    return {pdfs, images, docs};
  } catch (err) {
    await Promise.all(docs.map(({pdf}) => pdf.loadingTask.destroy()));
    throw err;
  }
}

/** Points links at the world packs: Compendium.magnus-archives-qol-unofficial.cyphers.Item.x -> Compendium.world.ma-cyphers.Item.x */
export function rewriteLinks(content, packNames) {
  const names = packNames.map((n) => n.replace(/[-]/g, "\\-")).join("|");
  const re = new RegExp(`${SOURCE_MODULE_ID.replace(/-/g, "\\-")}\\.(${names})(?![\\w-])`, "g");
  return JSON.parse(JSON.stringify(content).replace(re, `world.${PACK_PREFIX}$1`));
}

/** Drops the compendium-source `_key` fields, at every depth. */
function stripKeys(value) {
  if (Array.isArray(value)) return value.map(stripKeys);
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) if (k !== "_key") out[k] = stripKeys(v);
    return out;
  }
  return value;
}

function folderDepth(folder, byId) {
  let depth = 0;
  for (let f = folder; f?.folder; f = byId.get(f.folder)) depth++;
  return depth;
}

/** Creates or empties world.<prefix><name>, then fills it. Returns the pack. */
async function writePack(meta, {folders, docs}) {
  const name = `${PACK_PREFIX}${meta.name}`;
  let pack = game.packs.get(`world.${name}`);
  if (pack) {
    if (pack.documentName !== meta.type) throw new Error(loc("Errors.PackType", {pack: pack.collection}));
    await pack.configure({locked: false});
    const cls = getDocumentClass(meta.type);
    const ids = [...(await pack.getIndex()).keys()];
    if (ids.length) await cls.deleteDocuments(ids, {pack: pack.collection});
    const folderIds = pack.folders.map((f) => f.id);
    if (folderIds.length) await Folder.deleteDocuments(folderIds, {pack: pack.collection});
  } else {
    pack = await foundry.documents.collections.CompendiumCollection.createCompendium({
      name,
      label: meta.label,
      type: meta.type
    });
  }

  const byId = new Map(folders.map((f) => [f._id, f]));
  const byDepth = Map.groupBy(folders, (f) => folderDepth(f, byId));
  for (const depth of [...byDepth.keys()].sort((a, b) => a - b)) {
    await Folder.createDocuments(byDepth.get(depth), {pack: pack.collection, keepId: true});
  }
  await getDocumentClass(meta.type).createDocuments(docs, {pack: pack.collection, keepId: true});

  const config = {locked: true};
  if (meta.ownership) config.ownership = meta.ownership;
  await pack.configure(config);
  return pack;
}

/** Sidebar compendium folders from packs.json packFolders, reused by name on re-runs. */
async function placePacks(packFolders, packsByName) {
  const place = async (def, parent) => {
    let folder = game.folders.find(
      (f) => f.type === "Compendium" && f.name === def.name && (f.folder?.id ?? null) === (parent?.id ?? null)
    );
    folder ??= await Folder.create({
      name: def.name,
      type: "Compendium",
      color: def.color ?? null,
      sorting: def.sorting ?? "m",
      folder: parent?.id ?? null
    });
    for (const name of def.packs ?? []) await packsByName.get(name)?.setFolder(folder.id);
    for (const child of def.folders ?? []) await place(child, folder);
  };
  for (const def of packFolders) await place(def, null);
}

/**
 * Import from already-picked files: plain File objects, or {file, slot} from the dialog.
 * Returns {pack collection: document count}.
 */
export async function unlockFromFiles(files) {
  if (!game.user.isGM) throw new Error(loc("Errors.GMOnly"));
  const progress = ui.notifications.info(loc("Progress.Reading"), {progress: true});
  let opened = [];
  try {
    const [books, {packs: packList, packFolders}, imageList] = await Promise.all([
      fetchJson("books.json"),
      fetchJson("packs.json"),
      fetchJson("images.json")
    ]);
    const {pdfs, images, docs} = await readBooks(files, books, imageList);
    opened = docs;

    progress.update({pct: 0.1, message: loc("Progress.Parsing")});
    const parsed = await parseMagnusArchives(new Corpus(pdfs));
    const content = stripKeys(
      rewriteLinks(
        parsed,
        packList.map((p) => p.name)
      )
    );

    // Only packs the parsers produced are written. Any other pack is left as it is.
    const written = packList.filter((meta) => content[meta.name]?.docs.length);
    const skipped = packList.filter((meta) => !written.includes(meta));
    if (!written.length) throw new Error(loc("Errors.Empty"));

    const summary = {};
    const packsByName = new Map();
    for (const [i, meta] of written.entries()) {
      progress.update({pct: 0.15 + (0.75 * i) / written.length, message: loc("Progress.Pack", {pack: meta.label})});
      const pack = await writePack(meta, content[meta.name]);
      packsByName.set(meta.name, pack);
      summary[pack.collection] = content[meta.name].docs.length;
    }
    await placePacks(packFolders ?? [], packsByName);
    if (skipped.length) {
      ui.notifications.warn(loc("Errors.Skipped", {packs: skipped.map((meta) => meta.label).join(", ")}));
    }

    // Art only after the content is written. Not fatal: packs are done.
    progress.update({pct: 0.97, message: loc("Progress.Art")});
    try {
      const paths = await uploadImages(images, ART_DIR);
      console.log(`${MODULE_ID} | Saved ${paths.length} of ${imageList.length} images to ${ART_DIR}`);
    } catch (err) {
      console.error(`${MODULE_ID} |`, err);
      ui.notifications.warn(loc("Errors.Art", {error: err.message}));
    }

    const total = Object.values(summary).reduce((a, b) => a + b, 0);
    progress.update({pct: 1, message: loc("Progress.Done", {count: total, packs: written.length})});
    return summary;
  } catch (err) {
    progress.remove?.();
    throw err;
  } finally {
    // pdf.js 6: the loading task owns teardown (PDFDocumentProxy has no destroy()).
    await Promise.all(opened.map(({pdf}) => pdf.loadingTask.destroy()));
  }
}
