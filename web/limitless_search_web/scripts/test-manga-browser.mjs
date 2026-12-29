import { build } from "esbuild";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Loopback only. Exercise the production transports in a fresh, cookie-isolated browser.
const { outputFiles } = await build({ entryPoints: ["tests/browser/manga-requests.ts"],
  bundle: true, platform: "browser", format: "iife", target: "es2022", write: false });
const expected = new Set(["config", "search-all", "search", "search-document", "source-document", "image-bytes"]);
const observed = new Set();
const server = createServer((req, res) => {
  if (req.url === "/") {
    res.writeHead(200, { "Content-Type": "text/html", "Set-Cookie": "site_test=fixture; Path=/; HttpOnly; SameSite=Lax" });
    res.end('<!doctype html><meta charset="utf-8"><body><script src="/test.js"></script></body>');
    return;
  }
  if (req.url === "/test.js") {
    res.writeHead(200, { "Content-Type": "text/javascript" }); res.end(outputFiles[0].contents); return;
  }
  req.resume();
  const path = req.url?.split("/").at(-1);
  if (!req.url?.startsWith("/api/manga/") || !expected.has(path)) { res.writeHead(404).end(); return; }
  if (req.headers.cookie === "site_test=fixture" && req.method === (path === "config" ? "GET" : "POST")) observed.add(path);
  res.writeHead(path === "search-all" ? 200 : 403, { "cf-mitigated": "challenge", "Content-Type": "text/html", "Cache-Control": "no-store" });
  res.end("<html>Local verification fixture</html>");
});
const profile = await mkdtemp(join(tmpdir(), "limitless-browser-test-"));
try {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = "http://127.0.0.1:" + server.address().port;
  const chrome = spawn(process.env.CHROME_BIN || "google-chrome", [
    "--headless", "--disable-background-networking", "--no-first-run", "--no-default-browser-check",
    "--user-data-dir=" + profile, "--dump-dom", "--virtual-time-budget=8000", address,
  ], { timeout: 30_000, stdio: ["ignore", "pipe", "inherit"] });
  let dom = "";
  chrome.stdout.setEncoding("utf8").on("data", chunk => { dom += chunk; });
  const [code] = await once(chrome, "close");
  assert.equal(code, 0, "Set CHROME_BIN to a local Chrome or Chromium executable");
  assert.deepEqual(observed, expected, "All six manga endpoints must receive the test cookie");
  assert.match(dom, /data-result="pass"/, "All transports must identify a site challenge");
  console.log("Chrome passed all six manga cookie and challenge checks");
} finally {
  server.close(); server.closeAllConnections();
  await rm(profile, { recursive: true, force: true, maxRetries: 3 });
}
