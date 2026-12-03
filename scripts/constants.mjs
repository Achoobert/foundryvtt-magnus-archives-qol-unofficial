export const MODULE_ID = "magnus-archives-qol";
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

/** Module that unlocks the Magnus Archives compendiums from the GM's PDFs. */
export const IMPORTER_ID = "magnus-archives-pdf-importer";
/** The importer writes world packs named world.ma-cyphers, world.ma-foci, ... */
export const IMPORTER_PACK_PREFIX = "world.ma-";
