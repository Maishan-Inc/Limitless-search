import { build } from "esbuild";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const result = await build({
  absWorkingDir: root,
  entryPoints: ["scripts/manga-adapter-check.ts"],
  bundle: true,
  platform: "browser",
  target: "es2022",
  format: "iife",
  outfile: "public/manga-adapter-check.js",
  write: false,
});
const bytes = result.outputFiles[0].contents;
const version = createHash("sha256").update(bytes).digest("hex").slice(0, 16);
await writeFile(new URL("../public/manga-adapter-check.js", import.meta.url), bytes);
const html = new URL("../public/manga-adapter-check.html", import.meta.url);
await writeFile(html, (await readFile(html, "utf8")).replace(
  /manga-adapter-check\.js(?:\?v=[a-f\d]+)?/,
  `manga-adapter-check.js?v=${version}`,
));
console.log(`Built browser adapter verifier ${version}`);
