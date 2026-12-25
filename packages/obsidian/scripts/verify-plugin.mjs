import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
const main = readFileSync(join(root, 'main.js'), 'utf8');
const errors = [];
for (const k of ['id', 'name', 'version', 'minAppVersion', 'description', 'author']) {
  if (!manifest[k]) errors.push(`manifest missing field: ${k}`);
}
if (manifest.id !== 'splitnote') errors.push('manifest id must be "splitnote"');
if (!/^\d+\.\d+\.\d+$/.test(manifest.version)) errors.push('manifest version must be semver');
if (/node:fs|require\(['"]fs['"]\)|from ['"]fs['"]/.test(main)) errors.push('main.js contains node:fs reference');
if (!main.includes('SplitNotePlugin') && !main.includes('split-note')) errors.push('main.js missing plugin entry');
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
console.log('plugin verify OK: manifest fields present, main.js has no node:fs');
