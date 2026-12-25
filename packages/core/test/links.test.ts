import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { tokenize } from '../src/tokenizer';
import { parseLinks } from '../src/links';

const dir = join(__dirname, '../../../fixtures/vault');

describe('links', () => {
  it('parses links in fixture notes', () => {
    const files = readdirSync(dir).filter(f => f.endsWith('.md')).sort();
    for (const f of files) {
      const src = readFileSync(join(dir, f), 'utf8');
      const r = tokenize(src);
      const links = parseLinks(src, r);
      for (const l of links) {
        expect(src.slice(l.start, l.end)).toBe(l.raw);
      }
    }
    const meeting = readFileSync(join(dir, 'Meeting Notes 2024.md'), 'utf8');
    const links = parseLinks(meeting, tokenize(meeting));
    // code fence link must NOT be parsed
    expect(links.some(l => l.path === 'Not A Link')).toBe(false);
    expect(links.some(l => l.path === 'Database Notes')).toBe(true);
  });

  it('parses aliases, headings, block refs, embeds', () => {
    const src = [
      'See [[Note A|alias text]] and ![[Note B#Heading]] and [[Note C#^block-1]].',
      '',
      '```',
      '[[Inside Code]]',
      '```',
      '',
      '[[Note D#^b2|alias]]',
    ].join('\n');
    const links = parseLinks(src, tokenize(src));
    expect(links).toHaveLength(4);
    expect(links[0]).toMatchObject({ kind: 'link', path: 'Note A', alias: 'alias text', heading: null, blockRef: null });
    expect(links[1]).toMatchObject({ kind: 'embed', path: 'Note B', heading: 'Heading' });
    expect(links[2]).toMatchObject({ kind: 'link', path: 'Note C', blockRef: 'block-1' });
    expect(links[3]).toMatchObject({ kind: 'link', path: 'Note D', blockRef: 'b2', alias: 'alias' });
  });

  it('skips frontmatter links', () => {
    const src = '---\ntags: [a]\n---\n[[Real Link]]\n';
    const links = parseLinks(src, tokenize(src));
    expect(links.map(l => l.path)).toEqual(['Real Link']);
  });
});
