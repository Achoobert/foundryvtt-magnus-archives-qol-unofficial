/**
 * Runs every pack parser over the book corpus and returns {<pack>: {folders, docs}},
 * the same shape the YAML source had.
 *
 * Order matters for links. A parser registers each document it makes (registry.add) so later
 * parsers can @UUID-link to it. So: a pack that others link to runs before them
 * (skills, cyphers, focus-abilities, type-abilities), and linking packs run after
 * (descriptors, cypher-tables, foci, types).
 */
import {MODULE_ID} from "../../constants.mjs";
import {Registry} from "./docs.mjs";
import {parseDescriptors} from "./descriptors.mjs";
import {parseSkills} from "./skills.mjs";
import {parseCyphers} from "./cyphers.mjs";
import {parseGear} from "./gear.mjs";
import {parseTypes} from "./types.mjs";
import {parseArtefacts} from "./artefacts.mjs";
import {parseNpcs} from "./npcs.mjs";
import {parseFoci} from "./foci.mjs";
import {parseExampleCharacters} from "./example-characters.mjs";
import {parseCypherTables} from "./cypher-tables.mjs";
import {parseFaceYourFears} from "./face-your-fears.mjs";

export async function parseMagnusArchives(corpus, book = "core") {
  const registry = new Registry(MODULE_ID);
  const packs = {};
  const put = async (name, docs, folders = []) => {
    packs[name] = {folders, docs};
    for (const doc of docs) await registry.add(name, doc.name, doc.pages ? "JournalEntry" : "Item");
  };

  const skills = await parseSkills(corpus, book);
  await put("skills", skills);
  const skillNames = skills.map((doc) => doc.name);
  await put("descriptors", await parseDescriptors(corpus, registry, book, skillNames));

  await put("cyphers", await parseCyphers(corpus, book));

  const gear = await parseGear(corpus, book);
  await put("equipment", gear.equipment);
  await put("weapons-and-armors", gear["weapons-and-armors"]);

  // Type abilities register themselves inside parseTypes, before the type texts link to them.
  const types = await parseTypes(corpus, registry);
  await put("type-abilities", types["type-abilities"].docs, types["type-abilities"].folders);
  await put("types", types.types.docs, types.types.folders);

  // Needs cyphers registered (above), since each table result links to a cypher.
  const cypherTables = await parseCypherTables(corpus, registry);
  await put("cypher-tables", cypherTables.docs, cypherTables.folders);

  const artefacts = await parseArtefacts(corpus, registry);
  await put("artefacts", artefacts.docs, artefacts.folders);

  const npcs = await parseNpcs(corpus, registry);
  await put("npcs", npcs.docs, npcs.folders);

  // Optional supplement: null unless its PDF was given. Its docs join the core packs, in their
  // own folder. A name the core book already has keeps linking to the core doc.
  const fyf = await parseFaceYourFears(corpus);
  for (const [name, extra] of Object.entries(fyf ?? {})) {
    packs[name].folders.push(...extra.folders);
    packs[name].docs.push(...extra.docs);
    const type = name === "npcs" ? "Actor" : "Item";
    for (const doc of extra.docs) if (!registry.find(name, doc.name)) await registry.add(name, doc.name, type, doc._id);
  }

  // Focus abilities register inside parseFoci, before the foci that link to them.
  const foci = await parseFoci(corpus, registry);
  await put("focus-abilities", foci["focus-abilities"].docs, foci["focus-abilities"].folders);
  await put("foci", foci.foci.docs, foci.foci.folders);

  // Sample characters copy their abilities, skills, cyphers and gear from the packs above.
  const example = await parseExampleCharacters(corpus, registry, packs);
  await put("example-characters", example.docs, example.folders);

  return packs;
}
