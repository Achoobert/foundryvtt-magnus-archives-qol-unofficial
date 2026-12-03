import {MODULE_ID} from "./constants.mjs";

/** Owl art the PDF importer saves from the core rulebook. */
export const PAUSE_ICON = "assets/magnus-archives/owl.webp";
/** Shipped owl, used until the PDFs are unlocked and the art exists. */
export const PAUSE_ICON_FALLBACK = `modules/${MODULE_ID}/styles/owl.svg`;

/** Swap Foundry's spinning pause icon and "Game Paused" text for the owl and the show title. */
export function registerPauseHooks() {
  Hooks.on("renderGamePause", (_app, element) => {
    const img = element.querySelector("img");
    if (img) {
      img.addEventListener("error", () => (img.src = PAUSE_ICON_FALLBACK), {once: true});
      img.src = PAUSE_ICON;
      img.classList.remove("fa-spin");
    }
    const caption = element.querySelector("figcaption");
    if (caption) caption.textContent = game.i18n.localize("MAGNUS_QOL.Pause");
  });
}
