import { copyFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));
const outputDirectory = new URL('../dist/server/', import.meta.url);

await mkdir(outputDirectory, { recursive: true });
await copyFile(
  new URL('../server/sites-worker.js', import.meta.url),
  new URL('../dist/server/index.js', import.meta.url),
);

console.log(`Prepared Sites worker in ${projectRoot}dist/server`);
