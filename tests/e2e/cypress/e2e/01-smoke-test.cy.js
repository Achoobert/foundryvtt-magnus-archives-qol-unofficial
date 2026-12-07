/* global cy, describe, expect, it */

const MODULE_ID = "magnus-archives-qol-unofficial";

function enterWorld() {
  cy.visit("/");
  cy.licenseAgreeAndClickAccept();
  cy.setupInputPasswordAndClickLogin();
  cy.closeTourOverlay();
  cy.launchTestWorldFromSetup();
  cy.loginAsGM();
}

describe("Smoke tests", () => {
  it("serves the Foundry home page", () => {
    cy.visit("/");
    cy.get("body", {timeout: 10000}).should("exist");
  });

  it("loads the Cypher System with the module and its requirements", () => {
    enterWorld();
    cy.window({timeout: 120000}).should((win) => {
      expect(win.game.system.id, "game.system.id").to.eq("cyphersystem");
      for (const id of [MODULE_ID, "dice-calculator", "dice-so-nice", "modern-names", "quench"]) {
        expect(win.game.modules.get(id)?.active, `${id} active`).to.eq(true);
      }
      expect(win.game.modules.get(`${MODULE_ID}-quench-tests`)?.active, "quench tests module active").to.eq(true);
    });
  });

  it("mounts the Horror Mode overlay", () => {
    enterWorld();
    cy.get("#magnus-archives-horror-layer", {timeout: 60000}).should("exist");
  });
});
