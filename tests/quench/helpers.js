export const MODULE_ID = "magnus-archives-qol-unofficial";
export const SYSTEM_ID = "cyphersystem";
export const LAYER_ID = "magnus-archives-horror-layer";
/** World pack names the PDF unlock writes get this prefix: world.ma-cyphers, ... */
export const PACK_PREFIX = "ma-";

/** A pack written by the unlock, e.g. pack("cyphers") -> world.ma-cyphers. */
export function pack(name) {
  return game.packs.get(`world.${PACK_PREFIX}${name}`);
}

export function api() {
  return game.modules.get(MODULE_ID)?.api;
}

/** Fail loudly rather than silently passing against the wrong setup. */
export function requireModuleActive() {
  if (game.system.id !== SYSTEM_ID) throw new Error(`Expected system '${SYSTEM_ID}', got '${game.system.id}'.`);
  if (!game.modules.get(MODULE_ID)?.active) throw new Error(`Module '${MODULE_ID}' is not active in this world.`);
}

/** Setting changes fan out through document hooks; give listeners a frame to catch up. */
export async function settle(ms = 50) {
  await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, ms)));
}

/** Wait until `check()` is true or time runs out. */
export async function waitFor(check, timeout = 3000) {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > timeout) return false;
    await settle(25);
  }
  return true;
}

/** Deletes documents created during a batch afterwards, so a failing test leaves no junk. */
export function createdDocsTracker(context) {
  const created = [];
  context.after(async () => {
    for (const doc of created.reverse()) {
      try {
        await doc.delete();
      } catch (error) {
        console.warn(`Quench cleanup failed for ${doc?.uuid}:`, error);
      }
    }
    created.length = 0;
  });
  return {
    track(doc) {
      created.push(doc);
      return doc;
    },
    async createActor(data) {
      return this.track(await Actor.create({name: "Quench PC", type: "pc", ...data}));
    }
  };
}
