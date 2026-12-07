/**
 * Unlock: the GM picks their PDFs, we read a few pages of each, derive the key, decrypt
 * data/content.bin and write its documents into world compendiums. All in the browser.
 */
import {ART_DIR, MODULE_ID, PACK_PREFIX, SOURCE_MODULE_ID} from "../constants.mjs";
import {encodeImage, findImages, uploadImages} from "./images.mjs";
import {bookTexts, matchesBook, unseal} from "./key.mjs";
import {getPdfJs, loadPdfDocument} from "./pdf-loader.mjs";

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
        <input type="file" id="${MODULE_ID}-${b.id}" name="pdf-${b.id}" accept="application/pdf" required>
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
      // Matching doesn't depend on the slot, so a file in the wrong slot still works.
      callback: (_event, button) => books.flatMap((b) => [...(button.form.elements[`pdf-${b.id}`]?.files ?? [])])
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
 * Matches each book in books.json to one of the files. Throws naming every missing book.
 * Returns the key page texts per book, plus the images.json art encoded while the PDFs are open.
 */
async function readBooks(files, books, imageList = []) {
  const docs = [];
  try {
    for (const file of files) {
      try {
        docs.push({file, pdf: await loadPdfDocument(file)});
      } catch (err) {
        throw new Error(loc("Errors.NotPdf", {name: file.name, error: err.message}));
      }
    }
    const textsByBook = [];
    const images = [];
    const missing = [];
    for (const book of books) {
      let texts = null;
      for (const {pdf} of docs) {
        if (pdf.numPages !== book.numPages) continue;
        const candidate = await bookTexts(pdf, book);
        if (await matchesBook(pdf.numPages, candidate, book)) {
          texts = candidate;
          images.push(...(await readBookImages(pdf, book, imageList)));
          break;
        }
      }
      if (texts) textsByBook.push(texts);
      else missing.push(book.label);
    }
    if (missing.length) throw new Error(loc("Errors.Missing", {books: missing.join(", ")}));
    return {textsByBook, images};
  } finally {
    // pdf.js 6: the loading task owns teardown (PDFDocumentProxy has no destroy()).
    await Promise.all(docs.map(({pdf}) => pdf.loadingTask.destroy()));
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

/** Unlock from already-picked File objects. Returns {pack collection: document count}. */
export async function unlockFromFiles(files) {
  if (!game.user.isGM) throw new Error(loc("Errors.GMOnly"));
  const progress = ui.notifications.info(loc("Progress.Reading"), {progress: true});
  try {
    const [books, {packs: packList, packFolders}, imageList] = await Promise.all([
      fetchJson("books.json"),
      fetchJson("packs.json"),
      fetchJson("images.json")
    ]);
    const {textsByBook, images} = await readBooks(files, books, imageList);

    progress.update({pct: 0.1, message: loc("Progress.Decrypting")});
    const res = await fetch(route("data/content.bin"));
    if (!res.ok) throw new Error(`Could not load data/content.bin (${res.status}).`);
    const sealed = await unseal(await res.arrayBuffer(), textsByBook);
    const content = stripKeys(
      rewriteLinks(
        sealed,
        packList.map((p) => p.name)
      )
    );

    const summary = {};
    const packsByName = new Map();
    for (const [i, meta] of packList.entries()) {
      progress.update({pct: 0.15 + (0.8 * i) / packList.length, message: loc("Progress.Pack", {pack: meta.label})});
      const pack = await writePack(meta, content.packs[meta.name] ?? {folders: [], docs: []});
      packsByName.set(meta.name, pack);
      summary[pack.collection] = content.packs[meta.name]?.docs.length ?? 0;
    }
    await placePacks(packFolders ?? [], packsByName);

    // Art only after the content unlocked, so a failed unlock saves nothing. Not fatal: packs are done.
    progress.update({pct: 0.97, message: loc("Progress.Art")});
    try {
      const paths = await uploadImages(images, ART_DIR);
      console.log(`${MODULE_ID} | Saved ${paths.length} of ${imageList.length} images to ${ART_DIR}`);
    } catch (err) {
      console.error(`${MODULE_ID} |`, err);
      ui.notifications.warn(loc("Errors.Art", {error: err.message}));
    }

    const total = Object.values(summary).reduce((a, b) => a + b, 0);
    progress.update({pct: 1, message: loc("Progress.Done", {count: total, packs: packList.length})});
    return summary;
  } catch (err) {
    progress.remove?.();
    throw err;
  }
}
