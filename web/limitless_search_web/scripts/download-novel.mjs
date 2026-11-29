import { build } from "esbuild";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";

const { values } = parseArgs({ options: {
  book: { type: "string" }, expect: { type: "string" }, out: { type: "string" },
  help: { type: "boolean", short: "h" },
} });
if (values.help) {
  console.log("NOVEL_FULLTEXT_API_URL=http://127.0.0.1:18921 npm run download:novel -- --book BOOK_ID --expect CHAPTER_COUNT [--out DIRECTORY]");
  process.exit(0);
}
if (!/^\d{10,20}$/.test(values.book ?? "") || !/^[1-9]\d{0,4}$/.test(values.expect ?? "")) {
  console.error("Both --book (Fanqie book ID) and --expect (exact chapter count) are required.");
  process.exit(1);
}

const project = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const output = resolve(values.out ?? join(project, "../../downloads/fanqie", values.book));
const work = await mkdtemp(join(tmpdir(), "limitless-novel-download-"));
const controller = new AbortController();
for (const name of ["SIGINT", "SIGTERM"]) process.once(name, () => controller.abort(new Error("Download cancelled; rerun to resume.")));
const { signal } = controller;
let manifest;

async function atomic(path, content) {
  await writeFile(path + ".tmp", content);
  await rename(path + ".tmp", path);
}
async function checkpoint() {
  manifest.updatedAt = new Date().toISOString();
  await atomic(join(output, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
}
function validChapter(chapter, entry) {
  return chapter?.id === entry.id && chapter.excerpt === false && chapter.font === null &&
    chapter.title?.replace(/\s/gu, "") === entry.title.replace(/\s/gu, "") &&
    Array.isArray(chapter.paragraphs) && chapter.paragraphs.length > 0 &&
    chapter.paragraphs.every(p => typeof p === "string" && p.trim().length > 0 && !/[\uE000-\uF8FF]/u.test(p));
}

try {
  await build({ entryPoints: [join(project, "src/lib/novels/source.ts"), join(project, "src/lib/novels/epub.ts")],
    outdir: work, bundle: true, platform: "node", format: "cjs", logLevel: "silent" });
  const require = createRequire(import.meta.url);
  const { getBook, getFullChapters, fullTextConfigured } = require(join(work, "source.js"));
  const { createEpub } = require(join(work, "epub.js"));
  if (!fullTextConfigured()) throw new Error("Configure NOVEL_FULLTEXT_API_URL for a usable full-text service first; official excerpts cannot complete this download.");
  const book = await getBook(values.book, signal);
  if (book.chapters.length !== Number(values.expect)) throw new Error(`Catalog count ${book.chapters.length} differs from --expect ${values.expect}.`);
  if (new Set(book.chapters.map(c => c.id)).size !== book.chapters.length) throw new Error("Duplicate catalog IDs.");
  await mkdir(join(output, "chapters"), { recursive: true });
  await atomic(join(output, "book.json"), JSON.stringify(book, null, 2) + "\n");
  manifest = { bookId: book.id, title: book.title, expected: book.chapters.length,
    status: "downloading", completed: 0, missing: book.chapters.map(c => c.id), chapters: [], artifacts: [], updatedAt: "" };
  await checkpoint();
  const chapters = new Map();
  for (const entry of book.chapters) {
    try {
      const cached = JSON.parse(await readFile(join(output, "chapters", entry.id + ".json"), "utf8"));
      if (cached.bookId === book.id && validChapter(cached.chapter, entry) &&
        cached.sha256 === createHash("sha256").update(JSON.stringify(cached.chapter)).digest("hex")) chapters.set(entry.id, cached.chapter);
    } catch (error) {
      if (error?.code !== "ENOENT" && !(error instanceof SyntaxError)) throw error;
    }
  }
  async function save(entry, chapter) {
    if (!validChapter(chapter, entry)) throw new Error(`Invalid, mismatched or excerpt-only chapter: ${entry.id}.`);
    const sha256 = createHash("sha256").update(JSON.stringify(chapter)).digest("hex");
    await atomic(join(output, "chapters", entry.id + ".json"), JSON.stringify({ bookId: book.id, sha256, chapter }) + "\n");
    chapters.set(entry.id, chapter);
  }
  async function update() {
    manifest.completed = chapters.size;
    manifest.missing = book.chapters.filter(c => !chapters.has(c.id)).map(c => c.id);
    await checkpoint();
  }
  await update();
  console.log(JSON.stringify({ event: "catalog", bookId: book.id, title: book.title, expected: book.chapters.length, resumed: chapters.size, output }));
  // Check the first, middle and final chapters before sending the bulk requests.
  const probe = [...new Set([book.chapters[0], book.chapters[Math.floor(book.chapters.length / 2)], book.chapters.at(-1)])].filter(c => !chapters.has(c.id));
  if (probe.length) {
    const result = await getFullChapters(book.id, probe.map(c => c.id), signal);
    for (const entry of probe) await save(entry, result.get(entry.id));
    await update();
    console.log(JSON.stringify({ event: "probe", chapters: probe.map(c => ({ id: c.id, characters: chapters.get(c.id).paragraphs.join("").length })) }));
  }
  for (let attempt = 1; attempt <= 3; attempt++) {
    const missing = book.chapters.filter(c => !chapters.has(c.id));
    if (!missing.length) break;
    for (let offset = 0; offset < missing.length; offset += 20) {
      signal.throwIfAborted();
      const batch = missing.slice(offset, offset + 20);
      await delay(attempt * 1000, undefined, { signal });
      try {
        const result = await getFullChapters(book.id, batch.map(c => c.id), signal);
        for (const entry of batch) {
          const chapter = result.get(entry.id);
          if (validChapter(chapter, entry)) await save(entry, chapter);
        }
      } catch (error) {
        signal.throwIfAborted();
        console.error(JSON.stringify({ event: "batch_failed", attempt, firstChapter: batch[0].id, error: error.message }));
      }
      await update();
      console.log(JSON.stringify({ event: "progress", attempt, completed: chapters.size, expected: book.chapters.length, missing: manifest.missing.length }));
    }
  }
  if (chapters.size !== book.chapters.length) throw new Error(`${book.chapters.length - chapters.size} chapters are missing; partial cache retained, no complete book exported.`);
  const ordered = book.chapters.map(entry => chapters.get(entry.id));
  manifest.chapters = ordered.map(ch => ({ id: ch.id, title: ch.title, paragraphs: ch.paragraphs.length,
    characters: ch.paragraphs.join("").length, sha256: createHash("sha256").update(JSON.stringify(ch)).digest("hex") }));
  const title = book.title.replace(/[<>:"/\\|?*]/g, "_").replace(/\p{Cc}/gu, "_").slice(0, 100);
  const txt = `${book.title}\n${book.author}\n\n` + ordered.map(ch => ch.title + "\n\n" + ch.paragraphs.join("\n\n")).join("\n\n\n");
  const entries = book.chapters.map(entry => ({ ...entry, available: true, excerptOnly: false }));
  const { blob, skipped } = await createEpub(book, entries, signal, () => {}, {
    async chapter(bookId, id) { if (bookId !== book.id) throw new Error("Book mismatch"); return chapters.get(id) ?? null; },
    async font() { throw new Error("Full-text cache must not depend on an obfuscated web font."); },
  });
  if (skipped !== 0) throw new Error("EPUB omitted a chapter.");
  const epub = Buffer.from(await blob.arrayBuffer());
  for (const [name, content] of [[title + ".txt", Buffer.from(txt)], [title + ".epub", epub]]) {
    await atomic(join(output, name), content);
    manifest.artifacts.push({ name, bytes: content.length, sha256: createHash("sha256").update(content).digest("hex") });
  }
  manifest.status = "complete";
  manifest.suspiciousShortChapters = manifest.chapters.filter(ch => ch.characters < 200).map(ch => ch.id);
  await checkpoint();
  console.log(JSON.stringify({ event: "complete", expected: book.chapters.length, completed: chapters.size, output, artifacts: manifest.artifacts }));
} catch (error) {
  if (manifest) {
    manifest.status = signal.aborted ? "cancelled" : "incomplete";
    manifest.error = error.message;
    await checkpoint();
  }
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await rm(work, { recursive: true, force: true });
}
