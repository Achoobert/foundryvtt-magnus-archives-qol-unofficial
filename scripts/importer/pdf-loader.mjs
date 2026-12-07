import {MODULE_ID} from "../constants.mjs";

let pdfjsLibPromise = null;

export async function getPdfJs() {
  pdfjsLibPromise ??= import("../../vendor/pdfjs/pdf.mjs").then((lib) => {
    lib.GlobalWorkerOptions.workerSrc = foundry.utils.getRoute(`modules/${MODULE_ID}/vendor/pdfjs/pdf.worker.mjs`);
    return lib;
  });
  return pdfjsLibPromise;
}

/** Opens a File (from an <input type="file">) as a pdf.js document. Nothing leaves the browser. */
export async function loadPdfDocument(file) {
  const pdfjsLib = await getPdfJs();
  const data = new Uint8Array(await file.arrayBuffer());
  return pdfjsLib.getDocument({data, isEvalSupported: false}).promise;
}
