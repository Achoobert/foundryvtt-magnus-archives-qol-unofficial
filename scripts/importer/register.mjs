/**
 * Entry points for the PDF unlock: a settings menu and a button in the Compendium sidebar.
 */
import {MODULE_ID} from "../constants.mjs";
import {openUnlockDialog} from "./unlock.mjs";

/** Settings menus need an Application class; this one just opens the unlock dialog. */
class UnlockMenu extends foundry.applications.api.ApplicationV2 {
  async render() {
    openUnlockDialog();
    return this;
  }
}

export function registerImporter() {
  game.settings.registerMenu(MODULE_ID, "unlock", {
    name: "MAGNUS_PDF.Menu.Name",
    label: "MAGNUS_PDF.Menu.Label",
    hint: "MAGNUS_PDF.Menu.Hint",
    icon: "fa-solid fa-key",
    type: UnlockMenu,
    restricted: true
  });

  /** A button in the Compendium sidebar, so GMs find it where the packs will appear. */
  Hooks.on("renderCompendiumDirectory", (_app, html) => {
    if (!game.user.isGM || html.querySelector(`[data-action="${MODULE_ID}-unlock"]`)) return;
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.action = `${MODULE_ID}-unlock`;
    button.innerHTML = `<i class="fa-solid fa-key" inert></i> ${game.i18n.localize("MAGNUS_PDF.Menu.Label")}`;
    button.addEventListener("click", () => openUnlockDialog());
    (html.querySelector(".header-actions") ?? html.querySelector(".directory-header") ?? html).append(button);
  });
}
