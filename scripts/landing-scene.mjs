import {LANDING_SCENE_NAME, LANDING_SCENE_PACK, MODULE_ID} from "./constants.mjs";

/**
 * A brand new world has no scenes, so everyone lands on an empty canvas.
 * Import a scene from the base system's compendium and activate it.
 */
export async function ensureLandingScene() {
  if (!game.user.isGM || !(game.users.activeGM?.isSelf ?? true)) return null;
  if (game.scenes.size > 0) return null;

  const pack = game.packs.get(LANDING_SCENE_PACK);
  if (!pack) {
    console.warn(`${MODULE_ID} | Scene compendium ${LANDING_SCENE_PACK} not found.`);
    return null;
  }
  const index = await pack.getIndex();
  const entries = [...index];
  // Exact name first, then a variant like "Tabletop (dark)", then whatever the pack has.
  const entry =
    entries.find((e) => e.name === LANDING_SCENE_NAME) ??
    entries.find((e) => e.name?.startsWith(LANDING_SCENE_NAME)) ??
    entries[0];
  if (!entry) return null;

  const scene = await game.scenes.importFromCompendium(pack, entry._id, {navigation: true});
  if (!scene) return null;
  await scene.activate();
  ui.notifications.info(game.i18n.format("MAGNUS_QOL.Notify.LandingScene", {name: scene.name}));
  return scene;
}
