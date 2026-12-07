export const MODULE_ID = "magnus-archives-qol-unofficial";
export const SYSTEM_ID = "cyphersystem";

/** Base system setting that holds the Horror Mode level (the global GM Intrusion range). */
export const HORROR_LEVEL_SETTING = "globalGMIRange";

/**
 * Base system world settings this module pins. The module sets them on load,
 * reverts any change and locks their inputs in the settings window.
 */
export const FORCED_SETTINGS = Object.freeze({
  // One shared Horror Mode level instead of a GMI range per PC.
  useGlobalGMIRange: true,
  // Dice tray on the PC sheet: 0 hidden, 1 left, 2 right.
  diceTray: 1
});

/** Scene compendium in the base system and the scene to prefer from it. */
export const LANDING_SCENE_PACK = `${SYSTEM_ID}.scenes`;
export const LANDING_SCENE_NAME = "Tabletop";

/**
 * Base system settings whose default this module changes. Unlike FORCED_SETTINGS
 * these stay editable: a world that already picked a value keeps it.
 */
export const DEFAULT_SETTINGS = Object.freeze({
  // Sheet Customization background for actor sheets.
  sheetCustomizationBackgroundImage: "paper"
});

/** The PDF unlock writes world packs with this prefix: world.ma-cyphers, world.ma-foci, ... */
export const PACK_PREFIX = "ma-";
export const IMPORTER_PACK_PREFIX = `world.${PACK_PREFIX}`;
/** The module whose pack ids the content links to. Links are rewritten to the world packs on import. */
export const SOURCE_MODULE_ID = MODULE_ID;
/** Data/ folder the unlock saves PDF art into: Data/assets/magnus-archives/the-eye.webp */
export const ART_DIR = "assets/magnus-archives";
