import { describe, it, expect } from 'vitest';
import { buildReport, renderReportMarkdown, type VaultAdapter } from '../src/index';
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

describe('audit report', () => {
  it('ranks candidates by score and includes dangling links', async () => {
    const report = await buildReport(makeVault());
    expect(report.totalNotes).toBe(6);
    expect(report.candidates.length).toBeGreaterThan(0);
    for (let i = 1; i < report.candidates.length; i++) {
      expect(report.candidates[i - 1].score).toBeGreaterThanOrEqual(report.candidates[i].score);
    }
    expect(report.danglingLinks.length).toBeGreaterThan(0);
    expect(report.danglingLinks.some(d => d.target === 'Project Beta')).toBe(true);
  });

  it('detects redirect stubs and oversized notes', async () => {
    const vault = makeVault();
    const report = await buildReport(vault);
    expect(report.redirectStubs).toEqual([]);
    expect(report.oversizedNotes.every(n => n.wordCount >= 200)).toBe(true);
    // inject a redirect stub
    await vault.write('Stub Note.md', '---\nsplitnote-redirect: true\n---\n\nThis note was split.\n');
    const report2 = await buildReport(vault);
    expect(report2.redirectStubs).toContain('Stub Note');
  });

  it('detects fragment collisions by basename', async () => {
    const vault = makeVault();
    await vault.write('sub/Project Alpha.md', '# Project Alpha\n\nduplicate basename\n');
    const report = await buildReport(vault);
    const collision = report.fragmentCollisions.find(c => c.basename === 'project alpha');
    expect(collision).toBeDefined();
    expect(collision!.paths).toContain('Project Alpha');
    expect(collision!.paths).toContain('sub/Project Alpha');
  });

  it('renders markdown with all sections', async () => {
    const report = await buildReport(makeVault());
    const md = renderReportMarkdown(report);
    expect(md).toContain('SplitNote audit report');
    expect(md).toContain('Candidates');
    expect(md).toContain('Dangling links');
    expect(md).toContain('Redirect stubs');
    expect(md).toContain('Fragment collisions');
    expect(md).toContain('Notes still too big');
  });
});
