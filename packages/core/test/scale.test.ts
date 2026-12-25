import { describe, it, expect } from 'vitest';
import { SplitNoteCore, buildIndex, type VaultAdapter } from '../src/index';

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

const TOPICS = [
  ['alpha', 'beta', 'gamma'],
  ['delta', 'epsilon', 'zeta'],
  ['eta', 'theta', 'iota'],
  ['kappa', 'lambda', 'mu'],
];

function makeNote(i: number): string {
  const topicSet = TOPICS[i % TOPICS.length];
  const parts: string[] = [`# Note ${i}`, ''];
  for (let t = 0; t < 3; t++) {
    const topic = topicSet[t];
    parts.push(`## ${topic} section`, '');
    for (let p = 0; p < 3; p++) {
      parts.push(`Paragraph ${p} about ${topic} with ${topic}-specific vocabulary and unique ${topic} terms to keep cohesion within the topic.`, '');
    }
  }
  // cross-link to another note
  const other = (i + 1) % 200;
  parts.push(`See [[Note ${other}]] for more.`, '');
  return parts.join('\n');
}

describe('scale: 200 synthetic notes', () => {
  it('splits, leaves zero dangling links, and undoes byte-identically', async () => {
    const seed: Record<string, string> = {};
    for (let i = 0; i < 200; i++) seed[`Note ${i}.md`] = makeNote(i);
    const vault = new MemoryVault(seed);
    const original = new Map(vault.files);
    const core = new SplitNoteCore({ vault });

    const start = Date.now();
    let splitCount = 0;
    for (let i = 0; i < 200; i++) {
      const r = await core.split(`Note ${i}`, { minWords: 20 });
      if (r.split) splitCount++;
    }
    const elapsed = Date.now() - start;
    expect(splitCount).toBeGreaterThan(150);

    // zero dangling links after split
    const index = await buildIndex(vault);
    expect(index.unresolved.length).toBe(0);

    // undo every transaction; vault must be byte-identical
    for (let i = 0; i < splitCount; i++) {
      const tx = await core.undo();
      expect(tx).not.toBeNull();
    }
    expect(vault.files.size).toBe(original.size);
    for (const [k, v] of original) {
      expect(vault.files.get(k)).toBe(v);
    }

    // budget: 200 splits + 200 undos well under 60s
    expect(elapsed).toBeLessThan(60_000);
  }, 120_000);
});
