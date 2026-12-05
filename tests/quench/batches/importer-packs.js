import {MODULE_ID, pack, requireModuleActive} from "../helpers.js";

/**
 * Checks the world packs the unlock writes. The Cypress run unlocks (twice, to prove a re-run
 * refreshes instead of duplicating) before it runs Quench.
 */
const EXPECTED = {
  descriptors: 27,
  types: 4,
  foci: 32,
  "type-abilities": 186,
  "focus-abilities": 212,
  skills: 50,
  "example-characters": 1,
  "weapons-and-armors": 22,
  equipment: 56,
  cyphers: 52,
  "cypher-tables": 3,
  artefacts: 51,
  npcs: 65
};

export default function register(quench) {
  quench.registerBatch(
    `${MODULE_ID}.unlocked-packs`,
    (context) => {
      const {describe, it, assert, before, after} = context;

      describe("unlocked world packs", () => {
        before(() => requireModuleActive());

        for (const [name, count] of Object.entries(EXPECTED)) {
          it(`${name} holds ${count} valid documents`, async () => {
            const p = pack(name);
            assert.exists(p, `world.ma-${name} missing: run the unlock first`);
            assert.isTrue(p.locked, "pack is locked after unlock");
            const docs = await p.getDocuments();
            assert.equal(docs.length, count);
            if (p.documentName === "Item" || p.documentName === "Actor") {
              const types = new Set(game.documentTypes[p.documentName]);
              for (const doc of docs) assert.isTrue(types.has(doc.type), `${doc.name} has unknown type ${doc.type}`);
            }
          });
        }

        it("packs sit in the Magnus Archives sidebar folder", () => {
          for (const name of Object.keys(EXPECTED)) {
            let folder = pack(name)?.folder;
            while (folder?.folder) folder = folder.folder;
            assert.equal(folder?.name, "Magnus Archives", `${name} folder`);
          }
        });

        it("art from the PDFs is saved as webp in Data/assets/magnus-archives", async () => {
          const res = await fetch(foundry.utils.getRoute(`modules/${MODULE_ID}/images.json`));
          const names = (await res.json()).map((e) => `${e.name}.webp`);
          const FilePicker = foundry.applications.apps.FilePicker.implementation;
          const {files} = await FilePicker.browse("data", "assets/magnus-archives");
          const saved = files.map((f) => decodeURIComponent(f.split("/").pop()));
          for (const name of names) assert.include(saved, name);
        });

        it("NPCs are hidden from players", () => {
          assert.equal(pack("npcs").ownership.PLAYER, "NONE");
        });

        it("journal links all resolve", async () => {
          const broken = [];
          for (const name of ["descriptors", "types", "foci"]) {
            for (const entry of await pack(name).getDocuments()) {
              for (const page of entry.pages) {
                const html = await foundry.applications.ux.TextEditor.implementation.enrichHTML(page.text.content);
                const div = document.createElement("div");
                div.innerHTML = html;
                for (const a of div.querySelectorAll("a.content-link.broken"))
                  broken.push(`${entry.name}: ${a.textContent}`);
              }
            }
          }
          assert.deepEqual(broken, []);
        });

        it("documents use the art saved from the PDFs", async () => {
          const art = (name) => `assets/magnus-archives/${name}.webp`;
          const wrong = [];
          const expect = (doc, want) => doc.img !== want && wrong.push(`${doc.uuid}: ${doc.img}`);
          for (const name of ["equipment", "cyphers", "skills"]) {
            for (const doc of await pack(name).getDocuments()) expect(doc, art("tape-recorder"));
          }
          for (const doc of await pack("weapons-and-armors").getDocuments()) {
            expect(doc, art(doc.type === "attack" ? "handgun" : "tape-recorder"));
          }
          for (const doc of await pack("npcs").getDocuments()) {
            expect(doc, art("avatar"));
            if (doc.prototypeToken.texture.src !== art("avatar")) wrong.push(`${doc.uuid} token`);
          }
          const artefacts = pack("artefacts");
          for (const doc of await artefacts.getDocuments()) {
            expect(doc, art(doc.folder?.name === "Books" ? "book" : "artefact"));
          }
          assert.deepEqual(wrong, []);
        });

        it("no content still links to the module packs", async function () {
          // Reads every document in every unlocked pack; well past the 2s default on a cold server.
          this.timeout(30000);
          const stale = [];
          for (const name of Object.keys(EXPECTED)) {
            for (const doc of await pack(name).getDocuments()) {
              if (/Compendium\.magnus-archives-qol-unofficial\./.test(JSON.stringify(doc.toObject())))
                stale.push(doc.uuid);
            }
          }
          assert.deepEqual(stale, []);
        });

        it("cypher table draws resolve to cypher items", async () => {
          const table = (await pack("cypher-tables").getDocuments()).find((t) => t.name === "Random Cyphers");
          assert.exists(table);
          for (const result of table.results) {
            const item = await fromUuid(result.documentUuid);
            assert.equal(item?.type, "cypher", `${result.name} should link a cypher`);
          }
        });

        describe("importing", () => {
          const created = [];
          after(async () => {
            for (const doc of created) await doc.delete();
          });

          it("example character imports as a cyphersystem PC with its gear", async () => {
            const [source] = await pack("example-characters").getDocuments();
            const actor = await Actor.implementation.create(source.toObject());
            created.push(actor);
            assert.equal(actor.type, "pc");
            assert.equal(actor.system.basic.type, "Investigator");
            assert.equal(actor.system.pools.intellect.max, 14);
            assert.isAbove(actor.items.filter((i) => i.type === "skill").length, 0);
            assert.isAbove(actor.items.filter((i) => i.type === "attack").length, 0);
            assert.exists(actor.items.find((i) => i.type === "armor" && i.name === "Body armor"));
            const extraPool = actor.system.settings.general.additionalPool;
            assert.deepInclude(extraPool, {active: true, label: "The Eye", hasEdge: true});
          });

          it("weapon drops onto a PC as an attack", async () => {
            const actor = await Actor.implementation.create({name: "Pack test PC", type: "pc"});
            created.push(actor);
            const handgun = (await pack("weapons-and-armors").getDocuments()).find((i) => i.name === "Handgun");
            const [item] = await actor.createEmbeddedDocuments("Item", [handgun.toObject()]);
            assert.equal(item.type, "attack");
            assert.equal(item.system.basic.damage, 4);
          });
        });
      });
    },
    {displayName: "Magnus QoL: unlocked packs"}
  );
}
