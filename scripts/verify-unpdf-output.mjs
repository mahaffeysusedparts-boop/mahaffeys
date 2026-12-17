import { Worker } from 'node:worker_threads';
import { cp, mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const chunksDir = join(root, '.output/server/_chunks');
const packageDir = join(root, '.output/server/node_modules/unpdf');
const entries = await readdir(chunksDir);
const chunkName = entries.find((name) => name.includes('priceSheets') && name.endsWith('.mjs'));
if (!chunkName) throw new Error(`Expected a priceSheets chunk in ${chunksDir}`);

// The runtime image contains .output and no /app/node_modules. Resolve from a
// copy of that layout so a dependency in this checkout cannot satisfy the require.
const isolated = await mkdtemp(join(tmpdir(), 'unpdf-output-'));
try {
  const serverDir = join(isolated, 'server');
  const probe = join(serverDir, '_chunks', chunkName);
  await mkdir(dirname(probe), { recursive: true });
  await writeFile(probe, '');
  await cp(packageDir, join(serverDir, 'node_modules/unpdf'), { recursive: true, dereference: true });

  const modulePath = createRequire(probe).resolve('unpdf');
  const expected = join(serverDir, 'node_modules', 'unpdf') + sep;
  if (!modulePath.startsWith(expected)) {
    throw new Error(`unpdf resolved outside the server output: ${modulePath}`);
  }

  const bytes = await readFile(join(root, 'server/test-fixtures/parts-prices-synthetic.pdf'));
  const text = await extractText(modulePath, bytes);
  if (!text.includes('TEST PART A')) {
    throw new Error(`Copied unpdf did not extract the fixture PDF. Text: ${text.slice(0, 200)}`);
  }
  console.log(`unpdf resolved from the server output and extracted the fixture PDF: ${modulePath}`);
} finally {
  await rm(isolated, { recursive: true, force: true });
}

function extractText(modulePath, bytes) {
  const code = `
const { parentPort, workerData } = require('node:worker_threads');
(async () => {
  const { getDocumentProxy } = require(workerData.modulePath);
  const pdf = await getDocumentProxy(new Uint8Array(workerData.bytes), { isEvalSupported: false, disableFontFace: true, useSystemFonts: false });
  try {
    const page = await pdf.getPage(1);
    const content = await page.getTextContent();
    parentPort.postMessage({ text: content.items.map((item) => item.str || '').join(' ') });
  } finally {
    await pdf.destroy();
  }
})().catch((error) => parentPort.postMessage({ error: error && error.message ? error.message : 'PDF extraction failed' }));
`;
  const worker = new Worker(code, { eval: true, workerData: { modulePath, bytes } });
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (callback) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      callback();
    };
    const timer = setTimeout(() => finish(() => reject(new Error('PDF extraction timed out after 30 seconds'))), 30000);
    worker.once('message', (message) => finish(() => message.error ? reject(new Error(message.error)) : resolve(message.text ?? '')));
    worker.once('error', (error) => finish(() => reject(error)));
    worker.once('exit', (code) => finish(() => reject(new Error(`PDF worker exited (${code}) before returning text`))));
  }).finally(() => worker.terminate());
}
