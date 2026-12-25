import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { SplitNoteCore, CancelledError, type VaultAdapter } from '../src/index';

class MemoryVault implements VaultAdapter {
  files = new Map<string, string>();
  constructor(seed: Record<string, string> = {}) {
    for (const [k, v] of Object.entries(seed)) this.files.set(k, v);
  }
  async read(path: string) {
    const v = this.files.get(path);
    if (v === undefined) throw new Error(`not found: ${path}`);
    return v;
  }
  async write(path: string, content: string) { this.files.set(path, content); }
  async exists(path: string) { return this.files.has(path); }
  async list(prefix?: string) {
    return [...this.files.keys()].filter(p => !prefix || p.startsWith(prefix));
  }
  async rename(from: string, to: string) {
    const v = this.files.get(from);
    if (v === undefined) throw new Error(`not found: ${from}`);
    this.files.delete(from); this.files.set(to, v);
  }
  async delete(path: string) { this.files.delete(path); }
}

const NOTE = `# Big Note

Alpha topic paragraph with several words about alpha things and alpha ideas.

More alpha content continues here with additional alpha vocabulary and detail.

Beta topic paragraph with several words about beta things and beta ideas.

More beta content continues here with additional beta vocabulary and detail.

Gamma topic paragraph with several words about gamma things and gamma ideas.

More gamma content continues here with additional gamma vocabulary and detail.
`;

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else if (p.endsWith('.ts')) out.push(p);
  }
  return out;
}

describe('SplitNoteCore', () => {
  it('scans, proposes, splits and undoes via an in-memory adapter', async () => {
    const vault = new MemoryVault({ 'Big Note.md': NOTE });
    const events: string[] = [];
    const core = new SplitNoteCore({ vault, onEvent: e => events.push(e.stage) });
    const scan = await core.scan({ minWords: 10 });
    expect(scan.candidates.length).toBeGreaterThan(0);
    const propose = await core.propose('Big Note', { minWords: 10 });
    expect(propose.plan.fragments.length).toBeGreaterThan(1);
    expect(propose.parentStub).toContain('splitnote-redirect');
    const dry = await core.split('Big Note', { minWords: 10, dryRun: true });
    expect(dry.dryRun).toBe(true);
    expect(dry.files!.length).toBeGreaterThan(1);
    expect(vault.files.get('Big Note.md')).toBe(NOTE); // dry run writes nothing
    const real = await core.split('Big Note', { minWords: 10 });
    expect(real.split).toBe(true);
    expect(vault.files.get('Big Note.md')).toContain('splitnote-redirect');
    const tx = await core.undo();
    expect(tx).not.toBeNull();
    expect(vault.files.get('Big Note.md')).toBe(NOTE);
    expect(events).toContain('scan');
    expect(events).toContain('split');
  });

  it('supports cancellation', async () => {
    const vault = new MemoryVault({ 'Big Note.md': NOTE });
    const core = new SplitNoteCore({ vault });
    core.cancel();
    await expect(core.scan({ minWords: 10 })).rejects.toBeInstanceOf(CancelledError);
  });

  it('honours an external AbortSignal', async () => {
    const vault = new MemoryVault({ 'Big Note.md': NOTE });
    const ac = new AbortController();
    const core = new SplitNoteCore({ vault, signal: ac.signal });
    ac.abort();
    await expect(core.propose('Big Note', { minWords: 10 })).rejects.toBeInstanceOf(CancelledError);
  });

  it('core source contains no node:fs imports', () => {
    const srcDir = join(__dirname, '..', 'src');
    for (const f of walk(srcDir)) {
      const content = readFileSync(f, 'utf8');
      expect(content, f).not.toMatch(/node:fs|from ['"]fs['"]/);
    }
  });
});
