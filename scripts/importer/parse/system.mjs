/** Shared Cypher System item shapes, copied from the fields every item in the packs carries. */

export const ITEM_IMG = "assets/magnus-archives/tape-recorder.webp";

/** Pool rolls default to the base system's roll button settings. */
export function rollButton(pool = "Intellect", skill = "Trained") {
  return {
    pool,
    skill,
    assets: 0,
    effort1: 0,
    effort2: 0,
    effort3: 0,
    freeEffort: 0,
    stepModifier: "eased",
    additionalSteps: 0,
    additionalCost: 0,
    damage: 0,
    damagePerLOE: 3,
    teen: "",
    bonus: 0,
    macroUuid: "",
    macroExecuteAsGM: false
  };
}

/** A cyphersystem item (skill, cypher, equipment...) with the base system's default fields. */
export function cypherItem({id, name, type, description, sort, basic, settings = {}, flags = {}, extra = {}}) {
  return {
    _id: id,
    name,
    type,
    img: ITEM_IMG,
    system: {
      version: 2,
      description,
      archived: false,
      favorite: false,
      basic,
      settings,
      ...extra
    },
    effects: [],
    folder: null,
    sort,
    ownership: {default: 0},
    flags
  };
}
