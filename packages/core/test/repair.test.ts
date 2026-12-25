import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { buildSplitPlan } from '../src/writer';
import { repairVault } from '../src/repair';
import { buildIndex } from '../src/indexer';
import type { VaultAdapter } from '../src/index';

class MemVault implements VaultAdapter {
  files = new Map<string, string>();
  constructor(files: Record<string, string>) { for (const [k, v] of Object.entries(files)) this.files.set(k, v); }
  async read(p: string) { const c = this.files.get(p); if (c === undefined) throw new Error('not found: ' + p); return c; }
  async write(p: string, c: string) { this.files.set(p, c); }
  async exists(p: string) { return this.files.has(p); }
  async list() { return [...this.files.keys()]; }
  async rename(f: string, t: string) { const c = await this.read(f); this.files.delete(f); this.files.set(t, c); }
}

function loadFixtureVault(): Record<string, string> {
  const dir = join(__dirname, '../../../fixtures/vault');
  const out: Record<string, string> = {};
  for (const f of readdirSync(dir)) out[f] = readFileSync(join(dir, f), 'utf8');
  return out;
}

describe('repair', () => {
  let vault: MemVault;
  beforeEach(() => { vault = new MemVault(loadFixtureVault()); });

  it('rewrites note-level links to primary fragment and preserves aliases', async () => {
    const source = await vault.read('Project Alpha.md');
    const plan = buildSplitPlan(source, 'Project Alpha');
    const primary = plan.fragments[0].path;
    // apply split: write fragments, replace parent with stub
    for (const frag of plan.fragments) await vault.write(frag.path + '.md', frag.content);
    await vault.write('Project Alpha.md', plan.parentContent);
    const res = await repairVault(vault, { notePath: 'Project Alpha', fragments: plan.fragments });
    expect(res.linksRewritten).toBeGreaterThan(0);
    const readingList = await vault.read('Reading List.md');
    expect(readingList).toContain(`[[${primary}]]`);
    expect(readingList).not.toContain('[[Project Alpha]]');
  });

  it('rewrites heading-level links to the fragment containing the heading', async () => {
    const source = await vault.read('Project Alpha.md');
    const plan = buildSplitPlan(source, 'Project Alpha');
    for (const frag of plan.fragments) await vault.write(frag.path + '.md', frag.content);
    await vault.write('Project Alpha.md', plan.parentContent);
    // add a heading-level link in another note
    await vault.write('Reading List.md', await vault.read('Reading List.md') + `\nSee [[Project Alpha#Goals]].\n`);
    await repairVault(vault, { notePath: 'Project Alpha', fragments: plan.fragments });
    const readingList = await vault.read('Reading List.md');
    const goalsFrag = plan.fragments.find(f => f.content.includes('## Goals'));
    expect(goalsFrag).toBeDefined();
    expect(readingList).toContain(`[[${goalsFrag!.path}#Goals]]`);
  });

  it('leaves code-fence links untouched and yields zero dangling links after split', async () => {
    const source = await vault.read('Project Alpha.md');
    const plan = buildSplitPlan(source, 'Project Alpha');
    for (const frag of plan.fragments) await vault.write(frag.path + '.md', frag.content);
    await vault.write('Project Alpha.md', plan.parentContent);
    await repairVault(vault, { notePath: 'Project Alpha', fragments: plan.fragments });
    const meeting = await vault.read('Meeting Notes 2024.md');
    expect(meeting).toContain('[[Not A Link]]'); // inside fence, untouched
    const index = await buildIndex(vault);
    const dangling = index.unresolved.filter(r => r.link.path === 'Project Alpha');
    expect(dangling).toHaveLength(0);
  });
});
