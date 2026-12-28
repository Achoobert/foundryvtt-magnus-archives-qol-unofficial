/* global Cypress, cy, describe, expect, it */

const MODULE_ID = "magnus-archives-qol-unofficial";

/** Which local file goes in which dialog slot (slot names come from books.json ids). */
const SLOTS = {
  core: /Roleplaying_Game\.pdf$/,
  "players-guide": /Player_s_Guide\.pdf$/,
  "make-your-statement": /Make_Your_Statement.*\.pdf$/,
  // Optional supplement: picked only when its PDF is in PDF_DIR.
  "face-your-fears": /Face_Your_Fears.*\.pdf$/
};
const OPTIONAL = new Set(["face-your-fears"]);

/** Reads each PDF into a selectFile entry (selectFile can't take paths outside the project). */
function readPdfs(paths) {
  const files = [];
  for (const path of paths) {
    cy.readFile(path, null).then((contents) => {
      files.push({contents, fileName: path.split("/").pop(), mimeType: "application/pdf"});
    });
  }
  return cy.wrap(files);
}

/** Drives the real UI: Compendium tab button -> dialog -> pick every PDF in PDF_DIR -> Unlock. */
function unlockFromSidebar(pdfs) {
  cy.turnOffWarningsIfTheyExist();
  cy.get('#sidebar-tabs [data-tab="compendium"], nav.tabs [data-tab="compendium"]').first().click({force: true});
  cy.get(`[data-action="${MODULE_ID}-unlock"]`, {timeout: 20000}).should("be.visible").click();
  for (const [id, pattern] of Object.entries(SLOTS)) {
    const file = pdfs.find((f) => pattern.test(f.fileName));
    if (!file && OPTIONAL.has(id)) continue;
    expect(file, `PDF for ${id} in ${Cypress.env("PDF_DIR")}`).to.exist;
    cy.get(`#${MODULE_ID}-dialog input[name="pdf-${id}"]`, {timeout: 20000}).selectFile(file, {force: true});
  }
  cy.get(`#${MODULE_ID}-dialog button[data-action="ok"]`).click();
  cy.contains("#notifications .notification", "Magnus Archives content unlocked", {timeout: 300000}).should("exist");
}

describe("Unlock from PDFs", () => {
  it("builds the world packs from the PDFs, and a re-run refreshes them", () => {
    cy.task("listPdfs").then((pdfs) => {
      // Missing PDFs are an environment problem, not a code failure: say where we looked.
      expect(pdfs.length, `PDFs in ${Cypress.env("PDF_DIR")} (set sourcePdfDir in fvtt.config.js)`).to.be.at.least(3);
      readPdfs(pdfs).as("pdfFiles");
      cy.enterWorld();
      cy.get("@pdfFiles").then((files) => unlockFromSidebar(files));
      cy.window().should((win) => {
        expect(win.game.packs.get("world.ma-cyphers")?.index.size, "cyphers after first unlock").to.eq(52);
      });
      cy.get("@pdfFiles").then((files) => unlockFromSidebar(files));
      cy.window().should((win) => {
        expect(win.game.packs.get("world.ma-cyphers")?.index.size, "cyphers after re-run").to.eq(52);
        expect(win.game.packs.get("world.ma-npcs")?.index.size, "npcs after re-run").to.eq(65);
      });
    });
  });
});
