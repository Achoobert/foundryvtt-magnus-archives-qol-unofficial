/**
 * Art from the GM's own PDFs. images.json names each picture by book, PDF page (1-based, not
 * the printed page number) and pixel size. pdf.js decodes the embedded image with its soft mask
 * already applied, so we get the clean art with transparency, not a render of the whole page.
 *
 * findImages() only needs a pdf.js document and OPS, so the Node tests use it too.
 */

/** pdf.js image kinds (ImageKind in pdf.js). */
const KIND = {GRAYSCALE_1BPP: 1, RGB_24BPP: 2, RGBA_32BPP: 3};

/** Resolves a pdf.js page object once the worker has sent it. Ids starting g_ are document-wide. */
function getObject(page, id) {
  const store = id.startsWith("g_") ? page.commonObjs : page.objs;
  return new Promise((resolve, reject) => store.get(id, resolve, reject));
}

/**
 * Decoded images for `entries` (all from one book) in `pdf`.
 * Returns [{entry, image}] for hits and [{entry, error}] for misses. An entry matches the one
 * image of its size on its page; when a page paints several of that size (a plain copy under
 * the masked art, say), `index` picks the Nth in paint order and is required.
 */
export async function findImages(pdf, entries, OPS) {
  const results = [];
  for (const entry of entries) {
    try {
      if (entry.page < 1 || entry.page > pdf.numPages) throw new Error(`page ${entry.page} is out of range`);
      const page = await pdf.getPage(entry.page);
      const ops = await page.getOperatorList();
      const ids = new Set();
      ops.fnArray.forEach((fn, i) => {
        if (fn !== OPS.paintImageXObject) return;
        const [id, width, height] = ops.argsArray[i];
        if (width === entry.width && height === entry.height) ids.add(id);
      });
      const size = `${entry.width}x${entry.height} on page ${entry.page}`;
      if (!ids.size) throw new Error(`no image of ${size}`);
      if (ids.size > 1 && entry.index === undefined) {
        throw new Error(`${ids.size} images of ${size}: set "index" (0-${ids.size - 1}) to pick one`);
      }
      const id = [...ids][entry.index ?? 0];
      if (!id) throw new Error(`index ${entry.index} out of range: ${ids.size} images of ${size}`);
      const image = await getObject(page, id);
      if (!image) throw new Error(`image ${size} did not decode`);
      results.push({entry, image});
    } catch (err) {
      results.push({entry, error: err.message});
    }
  }
  return results;
}

/** A pdf.js decoded image -> RGBA ImageData-shaped {width, height, data}, or a bitmap to draw. */
function toRgba(image) {
  if (image.bitmap) return {bitmap: image.bitmap, width: image.width, height: image.height};
  const {width, height, kind, data} = image;
  if (kind === KIND.RGBA_32BPP)
    return {width, height, data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.length)};
  if (kind === KIND.RGB_24BPP) {
    const out = new Uint8ClampedArray(width * height * 4);
    for (let src = 0, dst = 0; dst < out.length; src += 3, dst += 4) {
      out[dst] = data[src];
      out[dst + 1] = data[src + 1];
      out[dst + 2] = data[src + 2];
      out[dst + 3] = 255;
    }
    return {width, height, data: out};
  }
  throw new Error(`unsupported image kind ${kind}`);
}

/** Decoded image -> webp Blob, in the browser. */
export async function encodeImage(image, {type = "image/webp", quality = 0.9} = {}) {
  const rgba = toRgba(image);
  const canvas = new OffscreenCanvas(rgba.width, rgba.height);
  const context = canvas.getContext("2d");
  if (rgba.bitmap) context.drawImage(rgba.bitmap, 0, 0);
  else context.putImageData(new ImageData(rgba.data, rgba.width, rgba.height), 0, 0);
  return canvas.convertToBlob({type, quality});
}

function filePicker() {
  return foundry.applications.apps.FilePicker.implementation;
}

/** Creates each level of `dir` under Data/, ignoring ones that already exist. */
async function ensureDirectory(dir) {
  let built = "";
  for (const part of dir.split("/")) {
    built = built ? `${built}/${part}` : part;
    try {
      await filePicker().createDirectory("data", built);
    } catch (err) {
      if (!String(err.message ?? err).includes("EEXIST")) throw err;
    }
  }
}

/** Uploads [{name, blob}] into Data/<dir>/<name>.webp. Overwrites earlier runs. Returns the paths. */
export async function uploadImages(images, dir) {
  if (!images.length) return [];
  await ensureDirectory(dir);
  const paths = [];
  for (const {name, blob} of images) {
    const file = new File([blob], `${name}.webp`, {type: blob.type});
    const res = await filePicker().upload("data", dir, file, {}, {notify: false});
    if (res?.path) paths.push(res.path);
  }
  return paths;
}
