import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildSplitPlan } from '../src/writer';

const fixture = (n: string) => readFileSync(`fixtures/vault/${n}`, 'utf8');

describe('writer', () => {
  it('splits Project Alpha into fragments with frontmatter inheritance', () => {
    const src = fixture('Project Alpha.md');
    const plan = buildSplitPlan(src, 'Project Alpha.md');
    expect(plan.fragments.length).toBeGreaterThanOrEqual(2);
    for (const f of plan.fragments) {
      expect(f.content).toContain('tags: [project, alpha]');
      expect(f.path).toMatch(/^Project Alpha — /);
    }
    expect(plan.parentContent).toContain('split into');
    expect(plan.parentContent).toContain('[[');
    expect(plan.parentContent).not.toContain('## Goals');
  });

  it('snapshots full plan for Project Alpha', () => {
    const src = fixture('Project Alpha.md');
    const plan = buildSplitPlan(src, 'Project Alpha.md');
    expect(plan.fragments.map(f => ({ path: f.path, content: f.content }))).toMatchSnapshot();
    expect(plan.parentContent).toMatchSnapshot();
  });

  it('dedupes colliding fragment paths', () => {
    const src = fixture('Project Alpha.md');
    const plan = buildSplitPlan(src, 'Project Alpha.md', { existingPaths: new Set(['Project Alpha — Goals']) });
    const paths = plan.fragments.map(f => f.path);
    expect(new Set(paths).size).toBe(paths.length);
    expect(paths).not.toContain('Project Alpha — Goals');
  });

  it('single-topic note yields one fragment and parent stub', () => {
    const src = fixture('Single Topic Note.md');
    const plan = buildSplitPlan(src, 'Single Topic Note.md');
    expect(plan.fragments.length).toBe(1);
    expect(plan.parentContent).toContain('split into 1 fragment');
  });

  it('respects filename template', () => {
    const src = fixture('Project Alpha.md');
    const plan = buildSplitPlan(src, 'Project Alpha.md', { filenameTemplate: '{note}/{topic}' });
    for (const f of plan.fragments) expect(f.path).toMatch(/^Project Alpha\//);
  });
});
