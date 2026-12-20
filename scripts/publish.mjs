import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { watermarkedPhoto } from '../src/watermark.mjs';

await rm('dist/images', { recursive: true, force: true });
await mkdir('dist/images', { recursive: true });
await Promise.all([
  cp('index.html', 'dist/index.html'),
  cp('contact.html', 'dist/contact.html'),
  cp('editorial.css', 'dist/editorial.css'),
  watermarkedPhoto('images/rossella.jpg').then(photo => writeFile('dist/images/rossella.webp', photo)),
  build({
    entryPoints: ['src/auth.js'],
    bundle: true,
    minify: true,
    format: 'esm',
    target: 'es2020',
    outfile: 'dist/auth.js',
  }),
]);
