import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, TARGETS } from './lib.mjs';

let failures = 0;
const fail = (message) => {
  failures += 1;
  console.error(`FAIL ${message}`);
};

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));

for (const target of TARGETS) {
  const base = join(ROOT, 'dist', target);
  const manifestPath = join(base, 'manifest.json');
  if (!existsSync(manifestPath)) {
    fail(`${target}: manifest.json not found (run the build first)`);
    continue;
  }
  const manifest = readJson(manifestPath);

  const referenced = new Set([
    manifest.action?.default_popup,
    manifest.options_ui?.page,
    ...Object.values(manifest.icons ?? {}),
    ...Object.values(manifest.action?.default_icon ?? {}),
    manifest.background?.service_worker,
    ...(manifest.background?.scripts ?? []),
    ...(manifest.content_scripts ?? []).flatMap((entry) => [...(entry.js ?? []), ...(entry.css ?? [])]),
    ...(manifest.declarative_net_request?.rule_resources ?? []).map((entry) => entry.path),
  ]);
  for (const file of referenced) {
    if (file && !existsSync(join(base, file))) fail(`${target}: referenced file is missing: ${file}`);
  }

  if (manifest.manifest_version !== 3) fail(`${target}: manifest_version must be 3`);
  if (target === 'chrome' && !manifest.background?.service_worker) fail('chrome: service_worker is required');
  if (target === 'firefox' && !manifest.background?.scripts) fail('firefox: background.scripts is required');
  if (target === 'firefox' && !manifest.browser_specific_settings?.gecko?.id) fail('firefox: gecko id is required');
  if (target === 'chrome' && 'browser_specific_settings' in manifest) fail('chrome: unexpected browser_specific_settings');

  for (const entry of manifest.declarative_net_request?.rule_resources ?? []) {
    const rules = readJson(join(base, entry.path));
    const ids = rules.map((rule) => rule.id);
    if (new Set(ids).size !== ids.length) fail(`${target}: duplicate rule ids in ${entry.path}`);
    for (const rule of rules) {
      if (!rule.condition?.urlFilter) fail(`${target}: ${entry.path} rule ${rule.id} has no urlFilter`);
      if (!rule.condition?.initiatorDomains?.length) fail(`${target}: ${entry.path} rule ${rule.id} is not scoped to initiators`);
      if (/videoplayback|googlevideo|ytimg/i.test(rule.condition?.urlFilter ?? '')) fail(`${target}: ${entry.path} rule ${rule.id} targets playback`);
    }
  }

  console.log(`ok   ${target}`);
}

process.exit(failures === 0 ? 0 : 1);
