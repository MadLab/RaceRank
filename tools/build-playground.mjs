import {copyFile, mkdir} from "node:fs/promises";

await mkdir("_site", {recursive: true});
for (const file of ["web/index.html", "web/playground.js", "js/algorithm.js", "js/defaults.js", "LICENSE"]) {
  await copyFile(file, "_site/" + file.split("/").at(-1));
}
await copyFile(new URL(import.meta.resolve("@madlab/glicko2")), "_site/glicko2.js");
await copyFile("node_modules/@madlab/glicko2/LICENSE", "_site/glicko2-LICENSE");
