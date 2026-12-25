import { describe, it, expect } from 'vitest';
import { buildIndex, type VaultAdapter } from '../src/index';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const FIXTURES = join(__dirname, '..', '..', '..', 'fixtures', 'vault');

function makeVault(): VaultAdapter {
  const files = new Map<string, string>();
  for (const f of readdirSync(FIXTURES)) {
    if (f.endsWith('.md')) files.set(f, readFileSync(join(FIXTURES, f), 'utf8'));
  }
  return {
    async read(p) { return files.get(p)!; },
    async write(p, c) { files.set(p, c); },
    async exists(p) { return files.has(p); },
    async list() { return [...files.keys()]; },
    async rename(from, to) { const c = files.get(from)!; files.delete(from); files.set(to, c); },
  };
}

describe('vault indexer', () => {
  it('indexes all fixture notes', async () => {
    const idx = await buildIndex(makeVault());
    expect(idx.notes.size).toBe(6);
    expect(idx.notes.get('Project Alpha')?.aliases).toEqual(['Alpha']);
    expect(idx.notes.get('Reading List')?.tags).toEqual(['reading']);
  });

  it('builds backlink map with exact counts', async () => {
    const idx = await buildIndex(makeVault());
    // Project Alpha links to Project Beta (unresolved) and Reading List links to Project Alpha
    expect(idx.backlinks.get('Project Alpha')?.length).toBe(1);
    expect(idx.backlinks.get('Project Alpha')?.[0].source).toBe('Reading List');
    expect(idx.backlinks.get('Database Notes')?.length).toBe(1);
    expect(idx.backlinks.get('Database Notes')?.[0].source).toBe('Meeting Notes 2024');
    expect(idx.backlinks.get('Reading List')?.length).toBe(1); // self-link from Reading List
  });

  it('flags unresolved links', async () => {
    const idx = await buildIndex(makeVault());
    const unresolvedTargets = idx.unresolved.map(u => u.link.path);
    expect(unresolvedTargets).toContain('Project Beta');
    expect(idx.unresolved.length).toBe(1);
  });

  it('resolves by alias', async () => {
    const idx = await buildIndex(makeVault());
    // Project Alpha has alias Alpha; no fixture links to it, but byAlias should contain it
    expect(idx.byAlias.get('alpha')).toBe('Project Alpha');
  });
});
