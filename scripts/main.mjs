import {MODULE_ID, SYSTEM_ID} from "./constants.mjs";
import {applyDefaultSettings, applyForcedSettings, registerForcedSettingsHooks} from "./forced-settings.mjs";
import {createHorrorApi, initializeHorrorOverlay} from "./horror/horror-controller.mjs";
import {horrorOverlayState} from "./horror/horror-overlay-state.mjs";
import {ensureLandingScene} from "./landing-scene.mjs";
import {registerPauseHooks} from "./pause.mjs";
import {registerSceneControlHooks} from "./scene-controls.mjs";
import {registerImporter} from "./importer/register.mjs";
import {openUnlockDialog, unlockFromFiles} from "./importer/unlock.mjs";
import {registerSettings} from "./settings.mjs";
import {enableStressOnExistingPCs, registerStressHooks} from "./stress.mjs";
import {promptUnlockIfNeeded, registerUnlockPromptHooks} from "./unlock-prompt.mjs";

const isCypher = () => game.system.id === SYSTEM_ID;

Hooks.once("init", () => {
  if (!isCypher()) {
    console.warn(`${MODULE_ID} | needs the ${SYSTEM_ID} system; staying off.`);
    return;
  }
  registerSettings();
  applyDefaultSettings();
  registerForcedSettingsHooks();
  registerStressHooks();
  registerSceneControlHooks();
  registerPauseHooks();
  registerUnlockPromptHooks();
  registerImporter();

  const module = game.modules.get(MODULE_ID);
  module.api = Object.freeze({
    horror: createHorrorApi(),
    horrorOverlayState,
    promptUnlockIfNeeded,
    openUnlockDialog,
    unlockFromFiles
  });
});

Hooks.once("ready", async () => {
  if (!isCypher()) return;
  initializeHorrorOverlay();
  try {
    await applyForcedSettings();
    await enableStressOnExistingPCs();
    await ensureLandingScene();
    await promptUnlockIfNeeded();
  } catch (error) {
    console.error(`${MODULE_ID} | setup failed`, error);
  }
  // Refresh scene controls so the renamed button shows without a reload.
  ui.controls?.render?.();
});
