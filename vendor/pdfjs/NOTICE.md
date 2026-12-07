`pdf.mjs` and `pdf.worker.mjs` are pdfjs-dist 6.5.438 (Mozilla's PDF.js, `build/*.min.mjs`),
licensed under the Apache License 2.0. Vendored because Foundry loads module code as native ES
modules with no bundling step.

To update: change the pdfjs-dist version in package.json, `pnpm install`, `pnpm vendor:pdfjs`, then
`pnpm seal` and `pnpm test` (a new pdf.js can extract page text differently, which changes the key).
