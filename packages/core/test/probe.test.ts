import { it } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildSplitPlan } from '../src/writer';
it('probe', () => {
  const src = readFileSync('fixtures/vault/Project Alpha.md','utf8');
  const plan = buildSplitPlan(src, 'Project Alpha');
  console.log('parentFrontmatter:', JSON.stringify(plan.parentFrontmatter));
  console.log('parentContent:', plan.parentContent);
});
