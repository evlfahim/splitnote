import type { VaultAdapter } from './index';
import { computeRepair } from './repair';
import { buildRedirectStub } from './redirect';
import type { SplitPlan } from './writer';

export interface PlannedEdit {
  path: string;
  before: string | null;
  after: string;
}

export interface EditPlan {
  files: PlannedEdit[];
  parentStub: string;
}

/**
 * Single edit-generation path shared by dry-run and apply.
 * Computes every file that would be written: fragments, the parent redirect stub,
 * and every vault file whose links/embeds to the source note would be rewritten.
 */
export async function buildEditPlan(
  vault: VaultAdapter,
  notePath: string,
  plan: SplitPlan,
  opts: { primaryPath?: string; parentFrontmatter?: string[] } = {},
): Promise<EditPlan> {
  const norm = notePath.replace(/\.md$/i, '');
  const parentFile = norm + '.md';
  const files: PlannedEdit[] = [];

  for (const frag of plan.fragments) {
    const p = frag.path + '.md';
    files.push({ path: p, before: (await vault.exists(p)) ? await vault.read(p) : null, after: frag.content });
  }

  const parentStub = buildRedirectStub({
    notePath: norm,
    fragments: plan.fragments,
    parentFrontmatter: opts.parentFrontmatter ?? plan.parentFrontmatter,
  });
  files.push({ path: parentFile, before: await vault.read(parentFile), after: parentStub });

  // vault-wide link rewrites (excluding the parent stub itself — it is rewritten wholesale)
  const all = (await vault.list()).filter(f => f.toLowerCase().endsWith('.md'));
  for (const f of all) {
    if (f === parentFile) continue;
    const content = await vault.read(f);
    const { content: out, linksRewritten } = computeRepair(content, norm, plan.fragments, opts.primaryPath);
    if (linksRewritten > 0 && out !== content) {
      files.push({ path: f, before: content, after: out });
    }
  }

  return { files, parentStub };
}
