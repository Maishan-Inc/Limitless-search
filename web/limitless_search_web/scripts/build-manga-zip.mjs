import { build } from 'esbuild';
import { resolve } from 'node:path';

// A same-origin static module avoids the bundler's cached Blob bootstrap URL.
// Next public assets revalidate by default; no node configuration enters this bundle.
await build({
  entryPoints: [resolve('src/lib/manga/download/zip.worker.ts')],
  outfile: resolve('public/manga-zip-worker.js'),
  bundle: true,
  platform: 'browser',
  format: 'esm',
  target: 'es2022',
  minify: true,
  legalComments: 'inline',
});
