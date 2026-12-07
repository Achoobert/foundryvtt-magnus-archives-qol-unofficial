import {MODULE_ID, waitFor} from "../helpers.js";

export default function register(quench) {
  quench.registerBatch(
    `${MODULE_ID}.localization`,
    (context) => {
      const {describe, it, assert} = context;
      describe("Horror Mode naming", () => {
        it("renames GM Intrusion Range to Horror Mode", () => {
          assert.equal(game.i18n.localize("CYPHERSYSTEM.GMIRange"), "Horror Mode");
        });

        it("relabels the token scene control button", () => {
          const tool = ui.controls?.controls?.tokens?.tools?.gmiRange;
          assert.exists(tool, "gmiRange tool should exist on the token controls");
          assert.equal(tool.title, "Horror Mode");
          assert.include(tool.icon, "fa-skull");
        });
      });

      describe("pause banner", () => {
        it("shows the owl and the show title", async () => {
          await ui.pause.render({force: true});
          const img = ui.pause.element.querySelector("img");
          // The owl art comes from the PDF import; the shipped svg covers worlds without it.
          const expected = game.packs.has("world.ma-cyphers")
            ? "assets/magnus-archives/owl.webp"
            : "magnus-archives-qol-unofficial/styles/owl.svg";
          await waitFor(() => img.complete);
          assert.include(img.getAttribute("src"), expected);
          // Foundry's #pause img rule pins a 100px square; the wide owl needs width: auto.
          assert.notEqual(getComputedStyle(img).width, "100px", "owl width is not pinned to 100px");
          assert.isFalse(img.classList.contains("fa-spin"));
          assert.equal(ui.pause.element.querySelector("figcaption").textContent, "The Magnus Archives");
        });
      });
    },
    {displayName: "Magnus QoL: naming"}
  );
}
