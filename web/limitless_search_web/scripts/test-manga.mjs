import { mkdtemp, rm, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const output = await mkdtemp(join(tmpdir(), "limitless-manga-tests-"));
try {
  execFileSync(process.execPath, [require.resolve("typescript/bin/tsc"), "-p", "tests/manga/tsconfig.json", "--outDir", output], { stdio: "inherit" });
  const tests = (await readdir(join(output, "tests/manga"))).filter(f => f.endsWith(".test.js")).map(f => join(output, "tests/manga", f));
  execFileSync(process.execPath, ["--test", ...tests], { stdio: "inherit", env: { ...process.env, NODE_PATH: join(process.cwd(), 'node_modules') } });
} catch (error) {
  process.exitCode = typeof error.status === "number" ? error.status : 1;
} finally {
  await rm(output, { recursive: true, force: true });
}
