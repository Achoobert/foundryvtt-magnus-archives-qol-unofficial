# Unofficial Magnus Archives QoL for Cypher System

Opinionated Foundry VTT module that sets up the [Cypher System](https://github.com/mrkwnzl/cyphersystem-foundryvtt) for a Magnus Archives game.

Much thanks to the actual maintainers. This essentially a playlist of other mods, changing some settings, and re-labeling some UI to make the system more intuitive for those starting with the MG.

## What it does

- **Horror Mode overlay.** GM Intrusion Range sets a screen overlay on every client: dark vignette, blood, VCR static, tracking glitches, and heartbeat pulses. Each effect has a toggle settings.
- **Horror Mode naming.** "GM Intrusion Range" is renamed "Horror Mode" in the token controls and its window, with a skull icon.
- **Pinned settings.** `cyphersystem.useGlobalGMIRange` is kept on and `cyphersystem.diceTray` is kept on the left of the sheet.
- **Stress.** Stress is on for every PC sheet
- **Landing scene.** If the world has no scenes, the GM imports "Tabletop" from the Cypher System scene compendium and activates it.
- **Book content from your PDFs.** Builds the Magnus Archives compendiums (descriptors, types, foci, abilities, cyphers, NPCs...) from **your copies** of the books. The content ships encrypted; your PDFs are the key and never leave your browser.
- **Required modules:** Dice Tray (`dice-calculator`), Dice So Nice, Modern Names.

## Unlocking the compendiums

1. As GM, click the chat card button, the **Unlock from PDFs** button in the Compendium sidebar, or Settings → Magnus Archives content.
2. Select all three PDFs at once, unmodified(!) as downloaded:
   - The Magnus Archives Roleplaying Game (core rulebook)
   - The Magnus Archives Player's Guide
   - Make Your Statement
3. The packs appear under a **Magnus Archives** folder as world compendiums (`world.ma-cyphers`, ...).

Running it again refreshes the packs in place (doc ids are kept, so links and drag-ins keep working).

## Macros

```js
const horror = game.modules.get("magnus-archives-qol-unofficial").api.horror;
horror.level(); // current level
await horror.increase(1);
await horror.decrease(1);
await horror.set(8);
await horror.end(); // back to 1
```

## Development

```sh
pnpm install
cp fvtt.config.example.js fvtt.config.js   # fill in userDataPath, sourcePdfDir etc.
pnpm seal                # yml_source + PDFs -> data/content.bin + books.json
pnpm test:unit           # node: the PDFs unlock exactly the YAML source; wrong PDFs don't
pnpm dev:sync            # copy the module into Data/modules/magnus-archives-qol-unofficial
pnpm watch               # same, on every save
pnpm test:quench:sync    # copy tests/quench into Data/modules/magnus-archives-qol-unofficial-quench-tests
pnpm test:e2e            # headless Cypress: unlock through the UI, then every Quench batch
pnpm test                # all of the above
pnpm format
```

The test world (`testWorldName`, default `cypher_magnus_archives`) must run the `cyphersystem` system and have these enabled: this module, `dice-calculator`, `dice-so-nice`, `modern-names`, `quench`, `magnus-archives-qol-unofficial-quench-tests`.

Book content lives in `yml_source/` (local only, gitignored except `gm-macros`). Edit it, then `pnpm seal` and commit `data/content.bin`.

Art: the unlock also saves the pictures listed in `images.json` to `Data/assets/magnus-archives/<name>.webp`,
taken from the GM's own PDF (nothing ships with the module). Each entry is `book` (a books.json id), `page`
(1-based PDF page, which is the printed page + 2 in the core book) and the image's pixel `width`/`height`.
Find candidates with `pdfimages -list -f <page> -l <page> book.pdf`. When a page has several images of that
size (a plain copy under the masked art), add `index` to pick the Nth in paint order. `pnpm test:unit` checks each
entry resolves to one RGBA image.

Updating pdf.js: bump `pdfjs-dist` in package.json, `pnpm install`, `pnpm vendor:pdfjs`, `pnpm seal`,
`pnpm test:unit`. A new pdf.js may extract page text differently, which would change the key.

## Credits

The Magnus Archives Roleplaying Game is published by Monte Cook Games. This module contains none of its
text in readable form. pdf.js is Mozilla's, Apache 2.0 (see `vendor/pdfjs/NOTICE.md`).
The test world (`testWorldName`, default `magnusarchivesv1`) must run the `cyphersystem` system and have these enabled: this module, `dice-calculator`, `dice-so-nice`, `modern-names`, `quench`, `magnus-archives-qol-quench-tests`.

## Image credits

- **`assets/magnuslobby.webp`**: _A Marine_ by George Inness (1825–1894), circa 1874–75. Oil on canvas. Art Institute of Chicago, accession 1913.90 (Edward B. Butler Collection). Source: [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:George_Inness_-_A_Marine.jpg). Public domain (artist died 1894). Marked CC Public Domain Mark 1.0.
- **`assets/Album Sheet with Four Photographs_ Mr. and Mrs. Hussey in the Scotney Castle Library (recto); Possibly Charlotte Bridgeman and Emily Bridgeman and Charlotte Bridgeman (verso).jpg`**: Album sheet with four Victorian albumen photographs. Recto: Mr. and Mrs. Hussey in the Scotney Castle Library. Verso: possibly Charlotte Bridgeman, Emily Bridgeman, and Charlotte Bridgeman. Taken mid-to-late 19th century (circa 1850s–1880s). Public domain: copyright on the original print has expired.
