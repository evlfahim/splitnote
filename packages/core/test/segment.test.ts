import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { segment } from '../src/segment';

const FIX = join(__dirname, '..', '..', '..', 'fixtures', 'vault');

describe('segment', () => {
  it('4-topic fixture yields >=3 segments', () => {
    const src = readFileSync(join(FIX, 'Project Alpha.md'), 'utf8');
    const { segments, cutPoints } = segment(src);
    expect(segments.length).toBeGreaterThanOrEqual(3);
    expect(cutPoints.length).toBeGreaterThanOrEqual(2);
    for (const s of segments) expect(s.wordCount).toBeGreaterThan(0);
  });

  it('single-topic note yields 0 cuts', () => {
    const src = readFileSync(join(FIX, 'Single Topic Note.md'), 'utf8');
    const { cutPoints, segments } = segment(src);
    expect(cutPoints.length).toBe(0);
    expect(segments.length).toBe(1);
  });

  it('cut points are sorted and offsets valid', () => {
    const src = readFileSync(join(FIX, 'Project Alpha.md'), 'utf8');
    const { cutPoints } = segment(src);
    for (let i = 1; i < cutPoints.length; i++) expect(cutPoints[i].blockIndex).toBeGreaterThan(cutPoints[i - 1].blockIndex);
    for (const c of cutPoints) expect(c.offset).toBeGreaterThanOrEqual(0);
  });
});
