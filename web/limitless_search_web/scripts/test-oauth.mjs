import { build } from "esbuild";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";

const output = await mkdtemp(join(tmpdir(), "limitless-oauth-tests-"));
try {
  const files = (await readdir("tests/oauth")).filter(file => file.endsWith(".test.ts"));
  for (const file of files) {
    await build({ entryPoints: [join("tests/oauth", file)], outfile: join(output, file.replace(/\.ts$/, ".cjs")), bundle: true, platform: "node", format: "cjs", target: "node20", packages: "external", tsconfig: "tsconfig.json", alias: { "server-only": resolve("tests/oauth/framework-stubs.ts"), "next/headers": resolve("tests/oauth/framework-stubs.ts"), "next/navigation": resolve("tests/oauth/framework-stubs.ts") } });
  }
  execFileSync(process.execPath, ["--test", ...files.map(file => join(output, file.replace(/\.ts$/, ".cjs")))], { stdio: "inherit", env: { ...process.env, NODE_PATH: join(process.cwd(), "node_modules") } });
} catch (error) { process.exitCode = typeof error.status === "number" ? error.status : 1; }
finally { await rm(output, { recursive: true, force: true }); }
