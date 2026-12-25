import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { buildSplitPlan } from '../src/writer';
import { applySplit, undoLast } from '../src/transaction';
import type { VaultAdapter } from '../src/index';

class MemVault implements VaultAdapter {
  files = new Map<string, string>();
  constructor(files: Record<string, string>) { for (const [k, v] of Object.entries(files)) this.files.set(k, v); }
  async read(p: string) { const c = this.files.get(p); if (c === undefined) throw new Error('not found: ' + p); return c; }
  async write(p: string, c: string) { this.files.set(p, c); }
  async exists(p: string) { return this.files.has(p); }
  async list() { return [...this.files.keys()]; }
  async rename(f: string, t: string) { const c = await this.read(f); this.files.delete(f); this.files.set(t, c); }
  async delete(p: string) { this.files.delete(p); }
}

function loadFixtureVault(): Record<string, string> {
  const dir = join(__dirname, '../../../fixtures/vault');
  const out: Record<string, string> = {};
  for (const f of readdirSync(dir)) out[f] = readFileSync(join(dir, f), 'utf8');
  return out;
}

describe('undo', () => {
  let vault: MemVault;
  let snapshot: Record<string, string>;
  beforeEach(() => {
    snapshot = loadFixtureVault();
    vault = new MemVault(snapshot);
  });

  it('split then undo restores the vault byte-identically', async () => {
    const source = await vault.read('Project Alpha.md');
    const plan = buildSplitPlan(source, 'Project Alpha');
    const tx = await applySplit(vault, { notePath: 'Project Alpha', plan });
    expect(tx.files.length).toBeGreaterThan(0);
    // stub exists
    const stub = await vault.read('Project Alpha.md');
    expect(stub).toContain('splitnote-redirect: true');
    // fragments exist
    for (const f of plan.fragments) expect(await vault.exists(f.path + '.md')).toBe(true);

    const undone = await undoLast(vault);
    expect(undone?.id).toBe(tx.id);

    const after = [...vault.files.keys()].sort();
    const before = Object.keys(snapshot).sort();
    expect(after).toEqual(before);
    for (const [k, v] of Object.entries(snapshot)) {
      expect(vault.files.get(k)).toBe(v);
    }
  });

  it('redirect stub lists both fragments and carries frontmatter', async () => {
    const source = await vault.read('Project Alpha.md');
    const plan = buildSplitPlan(source, 'Project Alpha');
    await applySplit(vault, { notePath: 'Project Alpha', plan, parentFrontmatter: ['tags: [project, alpha]'] });
    const stub = await vault.read('Project Alpha.md');
    expect(stub).toContain('splitnote-redirect: true');
    expect(stub).toContain('tags: [project, alpha]');
    for (const f of plan.fragments) expect(stub).toContain(`[[${f.path}]]`);
  });

  it('undo with empty log returns null', async () => {
    expect(await undoLast(vault)).toBeNull();
  });
});
