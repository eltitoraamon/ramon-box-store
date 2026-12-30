import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { build } from 'esbuild';

const outDir = resolve('node_modules/.tmp');
const outFile = resolve(outDir, 'domainRules.test.mjs');

mkdirSync(outDir, { recursive: true });

await build({
  entryPoints: [resolve('tests/unit/domainRules.test.ts')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: outFile,
  external: ['node:assert/strict', 'node:test'],
});

execFileSync(process.execPath, ['--test', outFile], { stdio: 'inherit' });
