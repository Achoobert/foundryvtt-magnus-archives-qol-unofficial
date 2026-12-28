# Unofficial Magnus Archives QoL for Cypher System

Foundry VTT module that sets up the [Cypher System](https://github.com/mrkwnzl/cyphersystem-foundryvtt) for a Magnus Archives game.

Much thanks to the system maintainers. This essentially changes some settings, re-labeling UI to make systems more intuitive for those starting with the MG. Optional PDF importing, the logic is heavily based on the work here [Call of Cthulhu PDF importer](https://github.com/dgladkov/coc-pdf-importer)

## Install

```
https://github.com/Achoobert/foundryvtt-magnus-archives-qol-unofficial/releases/latest/download/module.json
```

## What it does

- **Horror Mode overlay.** GM Intrusion Range sets a screen overlay on every client: dark vignette, blood, VCR static, tracking glitches, and heartbeat pulses. Each effect has a toggle settings.
- **Horror Mode naming.** "GM Intrusion Range" is renamed "Horror Mode" in the token controls and its window, with a skull icon.
- **Pinned settings.** `cyphersystem.useGlobalGMIRange` is kept on and `cyphersystem.diceTray` is kept on the left of the sheet.
- **Stress.** Stress is on for every PC sheet
- **Landing scene.** If the world has no scenes, the GM imports "Tabletop" from the Cypher System scene compendium and activates it.
- **Book content from your PDFs.** Reads the Magnus Archives compendiums (descriptors, skills, cyphers, and more as parsers land) from **your copies** of the books. No book text ships with the module; the PDFs are read in your browser and never leave it.
- **Required modules:** Dice Tray (`dice-calculator`), Dice So Nice, Modern Names.

## Importing the compendiums

1. As GM, click the chat card button, the **Unlock from PDFs** button in the Compendium sidebar, or Settings → Magnus Archives content.
2. Select the PDFs, unmodified(!) as downloaded:
   - The Magnus Archives Roleplaying Game (core rulebook)
   - The Magnus Archives Player's Guide
   - Make Your Statement
   - Face Your Fears (optional; its monsters, NPCs and artefacts go into the NPC and artefact packs, in a "Face Your Fears" folder)
3. The packs appear under a **Magnus Archives** folder as world compendiums (`world.ma-cyphers`, ...). A pack the parsers do not cover yet is left as it is.

Currently parsed: `skills`, `descriptors`, `cyphers`, `equipment`, and `weapons-and-armors` (all but body armor, improvised weapon, and unarmed strike). Still to do: `artefacts`, `foci`, `focus-abilities`, `type-abilities`, `types`, `npcs`, `cypher-tables`, `example-characters`. Each needs a parser in `scripts/importer/parse/`, registered in `parse/index.mjs`.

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
pnpm test:unit           # node: the PDFs parse into the YAML source (the expected output)
pnpm dev:sync            # copy the module into Data/modules/magnus-archives-qol-unofficial
pnpm watch               # same, on every save
pnpm test:quench:sync    # copy tests/quench into Data/modules/magnus-archives-qol-unofficial-quench-tests
pnpm test:e2e            # headless Cypress: unlock through the UI, then every Quench batch
pnpm test                # all of the above
pnpm format
```

The test world (`testWorldName`, default `cypher_magnus_archives`) must run the `cyphersystem` system and have these enabled: this module, `dice-calculator`, `dice-so-nice`, `modern-names`, `quench`, `magnus-archives-qol-unofficial-quench-tests`.

Book content lives in `yml_source/` (local only, gitignored except `gm-macros`). It is not shipped. It is the expected output of the PDF import: `pnpm test:unit` parses the PDFs and compares the result with it. The wording in the YAML is curated, so text is compared by word overlap, while names, types and stats must match.

Art: the unlock also saves the pictures listed in `images.json` to `Data/assets/magnus-archives/<name>.webp`,
taken from the GM's own PDF (nothing ships with the module). Each entry is `book` (a books.json id), `page`
(1-based PDF page, which is the printed page + 2 in the core book) and the image's pixel `width`/`height`.
Find candidates with `pdfimages -list -f <page> -l <page> book.pdf`. When a page has several images of that
size (a plain copy under the masked art), add `index` to pick the Nth in paint order. `pnpm test:unit` checks each
entry resolves to one RGBA image.

Face Your Fears support is a best guess, written without the book: `numPages` is `null` in
`books.json` (the PDF is found by its dialog slot or `Face_Your_Fears` in the file name) and the page
ranges in `scripts/importer/parse/face-your-fears.mjs` are placeholders. Grep for `TODO(FYF)` for what
to check against the real PDF.

Updating pdf.js: bump `pdfjs-dist` in package.json, `pnpm install`, `pnpm vendor:pdfjs`, then
`pnpm test:unit`. A new pdf.js may extract page text differently, which the import test will show.

## Credits

The Magnus Archives Roleplaying Game is published by Monte Cook Games. This module contains none of its
text in readable form. pdf.js is Mozilla's, Apache 2.0 (see `vendor/pdfjs/NOTICE.md`).
The test world (`testWorldName`, default `magnusarchivesv1`) must run the `cyphersystem` system and have these enabled: this module, `dice-calculator`, `dice-so-nice`, `modern-names`, `quench`, `magnus-archives-qol-quench-tests`.

## Image credits

- **`assets/magnuslobby.webp`**: _A Marine_ by George Inness (1825–1894), circa 1874–75. Oil on canvas. Art Institute of Chicago, accession 1913.90 (Edward B. Butler Collection). Source: [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:George_Inness_-_A_Marine.jpg). Public domain (artist died 1894). Marked CC Public Domain Mark 1.0.
- **`assets/Album Sheet with Four Photographs_ Mr. and Mrs. Hussey in the Scotney Castle Library (recto); Possibly Charlotte Bridgeman and Emily Bridgeman and Charlotte Bridgeman (verso).jpg`**: Album sheet with four Victorian albumen photographs. Recto: Mr. and Mrs. Hussey in the Scotney Castle Library. Verso: possibly Charlotte Bridgeman, Emily Bridgeman, and Charlotte Bridgeman. Taken mid-to-late 19th century (circa 1850s–1880s). Public domain: copyright on the original print has expired.
