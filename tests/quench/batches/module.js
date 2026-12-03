import {MODULE_ID, SYSTEM_ID, api} from "../helpers.js";

export default function register(quench) {
  quench.registerBatch(
    `${MODULE_ID}.module`,
    (context) => {
      const {describe, it, assert} = context;
      describe("module setup", () => {
        it("runs on the Cypher System", () => {
          assert.equal(game.system.id, SYSTEM_ID);
        });

        it("is active", () => {
          assert.isTrue(game.modules.get(MODULE_ID)?.active);
        });

        for (const id of ["dice-calculator", "dice-so-nice", "modern-names", "magnus-archives-pdf-importer"]) {
          it(`requires and has ${id} active`, () => {
            const required = game.modules.get(MODULE_ID).relationships.requires.map((r) => r.id);
            assert.include([...required], id, `module.json should require ${id}`);
            assert.isTrue(game.modules.get(id)?.active, `${id} should be enabled in this world`);
          });
        }

        it("exposes the horror API", () => {
          const horror = api()?.horror;
          assert.exists(horror);
          for (const fn of ["level", "set", "increase", "decrease", "end"]) assert.isFunction(horror[fn]);
        });
      });
    },
    {displayName: "Magnus QoL: module"}
  );
}
