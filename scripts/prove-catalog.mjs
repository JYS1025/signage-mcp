import { renameSync } from "node:fs";
import { join } from "node:path";
import { put } from "../dist/src/checkpoint.js";
import { buildCatalog } from "./catalog-fixture.mjs";
import { generated, scratch, workDir } from "./workspace.mjs";

const { dir, bytes, proof } = await buildCatalog(scratch("catalog", workDir()));
const output = generated("releases", "catalog");
const root = output.dir;
renameSync(dir, join(root, "demo"));
put(root, "signage-examples.zip", bytes);
output.finish();
console.log(JSON.stringify({ root, ...proof, skill: join(root, "demo", proof.skill) }, null, 2));
