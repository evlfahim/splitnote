import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { SplitNoteCore, type VaultAdapter } from '../src/index';

class MemVault implements VaultAdapter {
  files = new Map<string, string>();
  constructor(seed: Record<string, string>) { for (const [k, v] of Object.entries(seed)) this.files.set(k, v); }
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

describe('shared edit-generation path', () => {
  let snapshot: Record<string, string>;
  beforeEach(() => { snapshot = loadFixtureVault(); });

  it('dry-run diff matches exactly what apply writes', async () => {
    const vaultDry = new MemVault(snapshot);
    const coreDry = new SplitNoteCore({ vault: vaultDry });
    const dry = await coreDry.split('Project Alpha', { dryRun: true });
    expect(dry.dryRun).toBe(true);
    expect(dry.files!.length).toBeGreaterThan(1);

    const vaultApply = new MemVault(snapshot);
    const coreApply = new SplitNoteCore({ vault: vaultApply });
    const applied = await coreApply.split('Project Alpha');
    expect(applied.split).toBe(true);

    // every dry-run file matches the applied file byte-for-byte
    for (const f of dry.files!) {
      expect(vaultApply.files.get(f.path)).toBe(f.after);
    }
    // dry-run diff includes vault-wide link rewrites (not just fragments + stub)
    const paths = dry.files!.map(f => f.path);
    expect(paths).toContain('Project Alpha.md');
    expect(paths.some(p => p !== 'Project Alpha.md' && !p.startsWith('Project Alpha —'))).toBe(true);
    // dry-run wrote nothing
    expect(vaultDry.files.get('Project Alpha.md')).toBe(snapshot['Project Alpha.md']);
    // applied stub carries the redirect marker and inherited frontmatter
    const stub = vaultApply.files.get('Project Alpha.md')!;
    expect(stub).toContain('splitnote-redirect: true');
    expect(stub).toContain('tags: [project, alpha]');
  });
});

describe('applySplit frontmatter inheritance', () => {
  it('keeps parent tags/aliases/custom frontmatter without an explicit override', async () => {
    const seed: Record<string, string> = {
      'Custom Note.md': '---\ntags: [alpha, beta]\naliases: [Alpha]\nstatus: active\n---\n# Custom Note\n\nPara one about alpha things with many words here to pad.\n\n## Section\n\nPara two about beta things with many words here to pad.\n\n## More\n\nPara three about gamma things with many words here to pad.\n',
    };
    const vault = new MemVault(seed);
    const core = new SplitNoteCore({ vault });
    const dry = await core.split('Custom Note', { dryRun: true, minWords: 20 });
    expect(dry.dryRun).toBe(true);
    const applied = await core.split('Custom Note', { minWords: 20 });
    expect(applied.split).toBe(true);
    const stub = vault.files.get('Custom Note.md')!;
    expect(stub).toContain('splitnote-redirect: true');
    expect(stub).toContain('tags: [alpha, beta]');
    expect(stub).toContain('aliases: [Alpha]');
    expect(stub).toContain('status: active');
    // stub equals the dry-run parent stub
    const dryStub = dry.files!.find(f => f.path === 'Custom Note.md')!;
    expect(stub).toBe(dryStub.after);
  });
});

describe('propose includes vault-wide rewrites', () => {
  it('propose().files contains fragments, stub, and rewritten backlink files', async () => {
    const vault = new MemVault(loadFixtureVault());
    const core = new SplitNoteCore({ vault });
    const res = await core.propose('Project Alpha');
    expect(res.singleSegment).toBe(false);
    const paths = res.files.map(f => f.path);
    expect(paths).toContain('Project Alpha.md');
    expect(paths.some(p => p.startsWith('Project Alpha —'))).toBe(true);
    expect(paths).toContain('Reading List.md');
    // stub content matches plan.parentContent
    const stub = res.files.find(f => f.path === 'Project Alpha.md')!;
    expect(stub.after).toBe(res.parentStub);
    // backlink rewrite actually changed the file
    const reading = res.files.find(f => f.path === 'Reading List.md')!;
    expect(reading.after).not.toBe(reading.before);
  });
});
