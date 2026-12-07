import {MODULE_ID, api, requireModuleActive, waitFor} from "../helpers.js";

const promptCards = () => game.messages.filter((m) => m.getFlag(MODULE_ID, "unlockPrompt"));
const unlocked = () => game.packs.some((p) => p.collection.startsWith("world.ma-"));

export default function register(quench) {
  quench.registerBatch(
    `${MODULE_ID}.unlock-prompt`,
    (context) => {
      const {describe, it, assert, before, after} = context;

      describe("PDF unlock chat card", () => {
        before(() => requireModuleActive());

        // Put the world back the way the ready hook leaves it.
        after(async () => {
          if (game.user.isGM) await api().promptUnlockIfNeeded();
        });

        it("posts no card once the unlocked packs exist", async function () {
          if (!game.user.isGM || !unlocked()) this.skip();
          assert.isNull(await api().promptUnlockIfNeeded());
          assert.lengthOf(promptCards(), 0);
        });

        it("posts exactly one GM-only card while the packs are missing", async function () {
          if (!game.user.isGM || unlocked()) this.skip();
          await api().promptUnlockIfNeeded();
          const message = await api().promptUnlockIfNeeded();
          assert.exists(message);
          assert.lengthOf(promptCards(), 1, "older cards are replaced, not stacked");
          assert.isNotEmpty(message.whisper, "card is whispered");
          for (const id of message.whisper) assert.isTrue(game.users.get(id).isGM, "only GMs receive it");
        });

        it("button opens the unlock dialog", async function () {
          if (!game.user.isGM || unlocked()) this.skip();
          assert.isFunction(api().openUnlockDialog, "unlock API should be registered");
          const message = promptCards()[0] ?? (await api().promptUnlockIfNeeded());
          const dialog = () => foundry.applications.instances.get(`${MODULE_ID}-dialog`);
          try {
            const html = await message.renderHTML();
            html.querySelector(`[data-action="${MODULE_ID}-unlock-pdfs"]`).click();
            assert.isTrue(await waitFor(() => dialog()?.rendered), "unlock dialog should open");
          } finally {
            await dialog()?.close();
          }
        });
      });
    },
    {displayName: "Magnus QoL: PDF unlock prompt"}
  );
}
