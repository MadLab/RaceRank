import { copyFileSync, cpSync, mkdirSync } from "node:fs";

const root = new URL("../", import.meta.url);
const site = new URL("_site/", root);

mkdirSync(site, {recursive: true});
cpSync(new URL("web/", root), site, {recursive: true});
for (const dir of ["js", "examples"]) {
  cpSync(new URL(dir, root), new URL(dir, site), {recursive: true});
}
const glicko2 = new URL(import.meta.resolve("@madlab/glicko2"));
copyFileSync(glicko2, new URL("js/glicko2.js", site));
copyFileSync(new URL("../LICENSE", glicko2), new URL("js/glicko2-LICENSE", site));
