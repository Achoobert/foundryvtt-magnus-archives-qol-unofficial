import {MODULE_ID} from "../helpers.js";

/**
 * Only the GM macros ship as a module pack. Book content (descriptors, foci, cyphers, NPCs...)
 * ships encrypted (data/content.bin) and is checked by the unlocked-packs batch.
 */
const pack = (name) => game.packs.get(`${MODULE_ID}.${name}`);

export default function register(quench) {
  quench.registerBatch(
    `${MODULE_ID}.packs`,
    (context) => {
      const {describe, it, assert} = context;

      describe("compendium packs", () => {
        it("ships only the gm-macros pack", () => {
          const ours = game.packs.filter((p) => p.metadata.packageName === MODULE_ID).map((p) => p.metadata.name);
          assert.deepEqual(ours, ["gm-macros"]);
        });

        it("gm-macros loads 3 macros", async () => {
          const docs = await pack("gm-macros").getDocuments();
          assert.equal(docs.length, 3);
        });

        it("GM macros call this module's horror API", async () => {
          for (const macro of await pack("gm-macros").getDocuments()) {
            assert.include(macro.command, `game.modules.get("${MODULE_ID}").api.horror`);
          }
        });
      });
    },
    {displayName: "Magnus QoL: compendium packs"}
  );
}
