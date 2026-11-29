import { build } from "esbuild";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";

const output = await mkdtemp(join(tmpdir(), "limitless-novel-tests-"));
try {
  const unit = (await readdir("tests/manga")).filter(file => /^novel-.*\.test\.ts$/.test(file)).map(file => join("tests/manga", file));
  const integration = (await readdir("tests/novels")).filter(file => file.endsWith(".test.ts")).map(file => join("tests/novels", file));
  const tests = [];
  for (const [index, file] of [...unit, ...integration].entries()) {
    const target = join(output, `${index}.test.cjs`);
    await build({ entryPoints: [file], outfile: target, bundle: true, platform: "node", format: "cjs", target: "node20", packages: "external", tsconfig: "tsconfig.json", alias: { "server-only": resolve("tests/novels/server-only.ts") } });
    tests.push(target);
  }
  execFileSync(process.execPath, ["--test", ...tests], { stdio: "inherit", env: { ...process.env, NODE_PATH: join(process.cwd(), "node_modules") } });
} catch (error) { process.exitCode = typeof error.status === "number" ? error.status : 1; }
finally { await rm(output, { recursive: true, force: true }); }
