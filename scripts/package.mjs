import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, TARGETS, createZip, walk } from './lib.mjs';

const { version } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const releaseDir = join(ROOT, 'release');
mkdirSync(releaseDir, { recursive: true });

const archive = (directory, files) =>
  createZip(files.map((name) => ({ name, data: readFileSync(join(directory, name)) })));

for (const target of TARGETS) {
  const directory = join(ROOT, 'dist', target);
  const out = join(releaseDir, `universal-youtube-ad-blocker-${target}-${version}.zip`);
  writeFileSync(out, archive(directory, walk(directory)));
  console.log(`Wrote ${out}`);
}

const SKIP = /^(?:dist|release|node_modules|\.git)\//;
const sourceFiles = walk(ROOT).filter((name) => !SKIP.test(name));
const sourceOut = join(releaseDir, `universal-youtube-ad-blocker-source-${version}.zip`);
writeFileSync(sourceOut, archive(ROOT, sourceFiles));
console.log(`Wrote ${sourceOut}`);
