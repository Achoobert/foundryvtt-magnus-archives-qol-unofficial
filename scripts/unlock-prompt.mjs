/**
 * Until the PDF importer has created its world compendiums, the GM gets a chat card on load
 * with a button that opens the importer's unlock dialog.
 */
import {IMPORTER_ID, IMPORTER_PACK_PREFIX, MODULE_ID} from "./constants.mjs";

const FLAG = "unlockPrompt";
const ACTION = `${MODULE_ID}-unlock-pdfs`;

const isPromptCard = (message) => Boolean(message.getFlag(MODULE_ID, FLAG));

export const contentUnlocked = () => game.packs.some((pack) => pack.collection.startsWith(IMPORTER_PACK_PREFIX));

async function deletePromptCards() {
  const ids = game.messages.filter(isPromptCard).map((message) => message.id);
  if (ids.length) await ChatMessage.deleteDocuments(ids);
}

/**
 * Posts the unlock card if the importer's packs are missing, replacing any older card.
 * Removes stale cards once the packs exist. Only the active GM does this, so one card per world.
 * Resolves to the new message, or null when none was posted.
 */
export async function promptUnlockIfNeeded() {
  if (!game.user.isGM || game.user !== game.users.activeGM) return null;
  await deletePromptCards();
  if (!game.modules.get(IMPORTER_ID)?.active || contentUnlocked()) return null;

  const content = `
    <p>${game.i18n.localize("MAGNUS_QOL.Unlock.Prompt")}</p>
    <button type="button" data-action="${ACTION}">
      <i class="fa-solid fa-key" inert></i> ${game.i18n.localize("MAGNUS_QOL.Unlock.Button")}
    </button>`;
  return ChatMessage.create({
    content,
    whisper: ChatMessage.getWhisperRecipients("GM").map((user) => user.id),
    speaker: {alias: game.i18n.localize("MAGNUS_QOL.Pause")},
    flags: {[MODULE_ID]: {[FLAG]: true}}
  });
}

export function registerUnlockPromptHooks() {
  Hooks.on("renderChatMessageHTML", (message, html) => {
    if (!isPromptCard(message)) return;
    html.querySelector(`[data-action="${ACTION}"]`)?.addEventListener("click", async () => {
      const summary = await game.modules.get(IMPORTER_ID)?.api?.openUnlockDialog();
      if (summary && contentUnlocked()) await deletePromptCards();
    });
  });
}
