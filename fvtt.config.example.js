export default {
  // Folder that CONTAINS Data/ (Foundry → Configure Settings → User Data Path).
  userDataPath: "/path/to/FoundryVTT",
  // Cypress hits this (usually http://localhost:30000).
  baseURL: "http://localhost:30000",
  // World on the Foundry setup screen that Cypress launches for Quench e2e.
  // Must run the cyphersystem system with this module, dice-calculator, dice-so-nice,
  // modern-names, quench and magnus-archives-qol-unofficial-quench-tests enabled.
  testWorldName: "cypher_magnus_archives",
  // Gamemaster password in the test world. Blank joins with an empty field.
  gmPassword: "",
  // Optional Foundry admin password, used if /auth is shown.
  adminPassword: "",
  // Folder with your own unmodified Magnus Archives PDFs. The unlock-prompt e2e test deletes
  // the world.ma-* compendiums and rebuilds them from these. Relative to the repo root.
  sourcePdfDir: "../source magnus archives pdfs"
};
