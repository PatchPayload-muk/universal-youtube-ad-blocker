import { cpSync, existsSync, mkdirSync, rmSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, TARGETS } from './lib.mjs';

const source = join(ROOT, 'src', 'shared');

if (!existsSync(join(source, 'icons', 'icon128.png'))) {
  console.error('Icons are missing. Run "npm run icons" first.');
  process.exit(1);
}

for (const target of TARGETS) {
  const output = join(ROOT, 'dist', target);
  rmSync(output, { recursive: true, force: true });
  mkdirSync(output, { recursive: true });
  cpSync(source, output, { recursive: true });
  copyFileSync(join(ROOT, 'src', 'manifests', `${target}.json`), join(output, 'manifest.json'));
  console.log(`Built dist/${target}`);
}
