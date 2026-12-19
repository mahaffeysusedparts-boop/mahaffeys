import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const destRoot = join(process.cwd(), '.output/server/node_modules');

function packageDir(name) {
  try { return dirname(require.resolve(`${name}/package.json`)); }
  catch {
    let current = dirname(require.resolve(name));
    while (current !== dirname(current)) {
      if (existsSync(join(current, 'package.json'))) return current;
      current = dirname(current);
    }
    throw new Error(`Unable to locate package directory for ${name}`);
  }
}

function copyPackage(name) {
  const source = packageDir(name);
  const destination = join(destRoot, name);
  mkdirSync(dirname(destination), { recursive: true });
  cpSync(source, destination, { recursive: true });
  if (!existsSync(join(destination, 'package.json'))) {
    throw new Error(`Failed to copy ${name} into ${destination}`);
  }
  console.log(`[runtime] copied ${name} -> ${destination}`);
}

if (!existsSync(join(process.cwd(), '.output/server/index.mjs'))) {
  throw new Error('Production build output is missing. Run vite build first.');
}

for (const name of ['unpdf', '@napi-rs/canvas', '@napi-rs/canvas-linux-x64-gnu', 'tesseract.js', 'tesseract.js-core']) {
  try { copyPackage(name); }
  catch (error) {
    if (name.startsWith('@napi-rs/canvas-') || name.startsWith('tesseract.js')) {
      console.warn(`[runtime] optional package ${name} was not copied: ${error instanceof Error ? error.message : error}`);
      continue;
    }
    throw error;
  }
}
