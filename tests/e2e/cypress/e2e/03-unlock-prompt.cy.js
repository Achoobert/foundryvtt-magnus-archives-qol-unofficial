/* global Cypress, cy, describe, expect, it */

const QOL_ID = "magnus-archives-qol-unofficial";
const PACK_PREFIX = "world.ma-";
const CARD_BUTTON = `[data-action="${QOL_ID}-unlock-pdfs"]`;

/** Which local file goes in which unlock dialog slot (slot names come from books.json ids). */
const SLOTS = {
  core: /Roleplaying_Game\.pdf$/,
  "players-guide": /Player_s_Guide\.pdf$/,
  "make-your-statement": /Make_Your_Statement.*\.pdf$/,
  // Optional supplement: picked only when its PDF is in PDF_DIR.
  "face-your-fears": /Face_Your_Fears.*\.pdf$/
};
const OPTIONAL = new Set(["face-your-fears"]);

const unlockedPacks = (win) => win.game.packs.filter((p) => p.collection.startsWith(PACK_PREFIX));

function enterWorld() {
  cy.visit("/");
  cy.licenseAgreeAndClickAccept();
  cy.setupInputPasswordAndClickLogin();
  cy.closeTourOverlay();
  cy.launchTestWorldFromSetup();
  cy.loginAsGM();
  cy.window({timeout: 120000}).should((win) => {
    expect(win.game?.ready, "game.ready").to.eq(true);
  });
}

/** Reads each PDF into a selectFile entry (selectFile can't take paths outside the project). */
function readPdfs(paths) {
  const files = [];
  for (const [id, pattern] of Object.entries(SLOTS)) {
    const match = paths.find((p) => pattern.test(p));
    if (!match && OPTIONAL.has(id)) continue;
    expect(match, `PDF for ${id} in ${Cypress.env("PDF_DIR")} (set sourcePdfDir in fvtt.config.js)`).to.exist;
    cy.readFile(match, null).then((contents) => {
      files.push({id, contents, fileName: match.split("/").pop(), mimeType: "application/pdf"});
    });
  }
  return cy.wrap(files);
}

describe("PDF unlock prompt", () => {
  it("deletes the unlocked packs, prompts the GM, and the button rebuilds them", () => {
    // Check the PDFs first: without them the packs can't be rebuilt, so don't delete anything.
    cy.task("listPdfs").then((paths) => readPdfs(paths).as("pdfFiles"));

    enterWorld();

    cy.window().then(async (win) => {
      for (const pack of unlockedPacks(win)) await pack.deleteCompendium();
    });
    cy.window().should((win) => expect(unlockedPacks(win), "world.ma-* packs deleted").to.have.length(0));

    // Reload so the ready hook sees an empty world, as a GM would on a fresh install.
    cy.reload();
    cy.loginAsGM();
    cy.window({timeout: 120000}).should((win) => expect(win.game?.ready).to.eq(true));
    cy.turnOffWarningsIfTheyExist();

    cy.window().should((win) => {
      const cards = win.game.messages.filter((m) => m.getFlag(QOL_ID, "unlockPrompt"));
      expect(cards, "one unlock card").to.have.length(1);
      for (const id of cards[0].whisper) expect(win.game.users.get(id).isGM, "whispered to GMs only").to.eq(true);
    });

    cy.get('#sidebar-tabs [data-tab="chat"], nav.tabs [data-tab="chat"]').first().click({force: true});
    cy.get(`#chat ${CARD_BUTTON}, #chat-log ${CARD_BUTTON}`, {timeout: 20000}).last().click({force: true});

    cy.get(`#${QOL_ID}-dialog`, {timeout: 20000}).should("be.visible");
    cy.get("@pdfFiles").then((files) => {
      for (const file of files) {
        cy.get(`#${QOL_ID}-dialog input[name="pdf-${file.id}"]`).selectFile(file, {force: true});
      }
    });
    cy.get(`#${QOL_ID}-dialog button[data-action="ok"]`).click();

    cy.window({timeout: 300000}).should((win) => {
      expect(win.game.packs.get("world.ma-cyphers")?.index.size, "cyphers rebuilt").to.eq(52);
      expect(win.game.packs.get("world.ma-npcs")?.index.size, "npcs rebuilt").to.eq(65);
    });
    cy.window().should((win) => {
      const cards = win.game.messages.filter((m) => m.getFlag(QOL_ID, "unlockPrompt"));
      expect(cards, "card removed after unlock").to.have.length(0);
    });
  });
});
