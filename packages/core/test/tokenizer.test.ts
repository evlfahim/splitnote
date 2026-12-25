import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { tokenize } from '../src/tokenizer';

const dir = join(__dirname, '../../../fixtures/vault');
const files = readdirSync(dir).filter(f => f.endsWith('.md')).sort();

describe('tokenizer', () => {
  for (const f of files) {
    it(`snapshots ${f}`, () => {
      const src = readFileSync(join(dir, f), 'utf8');
      const r = tokenize(src);
      // verify offsets are consistent
      for (const b of r.blocks) {
        expect(src.slice(b.start, b.end)).toBe(b.text);
      }
      expect(r.frontmatter ? src.slice(r.frontmatter.start, r.frontmatter.end) : null).toBe(r.frontmatter?.raw ? src.slice(r.frontmatter.start, r.frontmatter.end) : null);
      expect({
        frontmatter: r.frontmatter ? { raw: r.frontmatter.raw, lineStart: r.frontmatter.lineStart, lineEnd: r.frontmatter.lineEnd } : null,
        blocks: r.blocks.map(b => ({ type: b.type, lineStart: b.lineStart, lineEnd: b.lineEnd, headingLevel: b.headingLevel, blockId: b.blockId })),
      }).toMatchSnapshot();
    });
  }
});
