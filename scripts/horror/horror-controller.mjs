import {HORROR_LEVEL_SETTING, SYSTEM_ID} from "../constants.mjs";
import {currentHorrorLevel, currentOverlayToggles, HOOK_OVERLAY_SETTINGS_CHANGED} from "../settings.mjs";
import {HORROR_LEVEL_MIN, normalizeHorrorLevel} from "./horror-mode.mjs";
import {HorrorOverlay} from "./horror-overlay.mjs";
import {horrorOverlayState} from "./horror-overlay-state.mjs";

const HORROR_SETTING_KEY = `${SYSTEM_ID}.${HORROR_LEVEL_SETTING}`;

let overlay = null;
let hooksRegistered = false;

export function currentHorrorOverlay() {
  return overlay;
}

export function refreshHorrorOverlay() {
  if (!overlay) return;
  overlay.mount();
  overlay.apply(horrorOverlayState(currentHorrorLevel(), currentOverlayToggles()));
}

/** Mount the overlay and keep it in step with the base system's global GMI range. */
export function initializeHorrorOverlay() {
  overlay?.destroy();
  overlay = new HorrorOverlay();
  overlay.mount();
  refreshHorrorOverlay();
  if (hooksRegistered) return overlay;
  hooksRegistered = true;
  // The base system registers globalGMIRange with no onChange, but world settings
  // are Setting documents, so every client sees these document hooks.
  const onSetting = (setting) => {
    if (setting?.key === HORROR_SETTING_KEY) refreshHorrorOverlay();
  };
  Hooks.on("createSetting", onSetting);
  Hooks.on("updateSetting", onSetting);
  Hooks.on(HOOK_OVERLAY_SETTINGS_CHANGED, refreshHorrorOverlay);
  // A canvas teardown can leave the layer detached; put it back.
  Hooks.on("canvasReady", refreshHorrorOverlay);
  return overlay;
}

function notifyHorrorChange(level, previous) {
  if (level === previous) return;
  const message =
    level <= HORROR_LEVEL_MIN
      ? game.i18n.localize("MAGNUS_QOL.Notify.Ended")
      : game.i18n.format(level > previous ? "MAGNUS_QOL.Notify.Rises" : "MAGNUS_QOL.Notify.Eases", {level});
  ui.notifications.info(message);
}

/** Write a new Horror Mode level into the base system setting (GM only). */
async function setHorrorLevel(value, {notify = true} = {}) {
  if (!game.user.isGM) throw new Error(game.i18n.localize("MAGNUS_QOL.Errors.GMOnly"));
  const previous = currentHorrorLevel();
  const level = normalizeHorrorLevel(value);
  if (level !== previous) {
    await game.settings.set(SYSTEM_ID, HORROR_LEVEL_SETTING, level);
    // Re-render any open Horror Mode (GMI range) window on other clients.
    game.socket?.emit(`system.${SYSTEM_ID}`, {operation: "renderGMIForm"});
  }
  if (notify) notifyHorrorChange(level, previous);
  return level;
}

function stepOf(step) {
  const numeric = Math.trunc(Number(step));
  return Number.isFinite(numeric) && numeric > 0 ? numeric : 1;
}

/** Macro-friendly API: game.modules.get("magnus-archives-qol-unofficial").api.horror */
export function createHorrorApi() {
  return Object.freeze({
    level: () => currentHorrorLevel(),
    set: (level, options) => setHorrorLevel(level, options),
    increase: (step = 1) => setHorrorLevel(currentHorrorLevel() + stepOf(step)),
    decrease: (step = 1) => setHorrorLevel(currentHorrorLevel() - stepOf(step)),
    end: () => setHorrorLevel(HORROR_LEVEL_MIN)
  });
}
