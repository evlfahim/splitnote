import type { FragmentPlan } from './writer';

export interface RedirectStubOptions {
  notePath: string;
  fragments: FragmentPlan[];
  parentFrontmatter?: string[]; // raw frontmatter lines inherited by the parent
}

/** Render the redirect stub left behind at the original note path. */
export function buildRedirectStub(opts: RedirectStubOptions): string {
  const lines: string[] = ['splitnote-redirect: true'];
  if (opts.parentFrontmatter) lines.push(...opts.parentFrontmatter);
  const body = opts.fragments.map(f => `- [[${f.path}]]`).join('\n');
  const n = opts.fragments.length;
  return `---\n${lines.join('\n')}\n---\n\nThis note was split into ${n} fragment${n === 1 ? '' : 's'}:\n\n${body}\n`;
}
