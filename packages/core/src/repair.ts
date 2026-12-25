import type { VaultAdapter } from './index';
import { tokenize } from './tokenizer';
import { parseLinks, type Wikilink } from './links';
import type { FragmentPlan } from './writer';

export interface RepairOptions {
  notePath: string;      // source note path (no ext)
  fragments: FragmentPlan[];
  primaryPath?: string;  // defaults to fragments[0].path
}

export interface RepairResult {
  filesChanged: string[];
  linksRewritten: number;
}

function normalizePath(p: string): string {
  return p.replace(/\\/g, '/').replace(/\.md$/i, '').replace(/^\.\//, '').replace(/\/+$/, '').trim();
}

function renderLink(kind: 'link' | 'embed', path: string, alias: string | null, heading: string | null, blockRef: string | null): string {
  let target = path;
  if (blockRef) target += `#^${blockRef}`;
  else if (heading) target += `#${heading}`;
  const aliasPart = alias ? `|${alias}` : '';
  return `${kind === 'embed' ? '!' : ''}[[${target}${aliasPart}]]`;
}

export async function repairVault(vault: VaultAdapter, opts: RepairOptions): Promise<RepairResult> {
  const notePath = normalizePath(opts.notePath);
  const fragments = opts.fragments;
  if (fragments.length === 0) return { filesChanged: [], linksRewritten: 0 };
  const primaryPath = opts.primaryPath ?? fragments[0].path;

  // map heading text -> fragment path, blockId -> fragment path
  const headingToFrag = new Map<string, string>();
  const blockToFrag = new Map<string, string>();
  for (const frag of fragments) {
    const { blocks } = tokenize(frag.content);
    for (const b of blocks) {
      if (b.type === 'heading') {
        const text = b.text.replace(/^#+\s*/, '').trim();
        if (text && !headingToFrag.has(text)) headingToFrag.set(text, frag.path);
      }
      if (b.blockId && !blockToFrag.has(b.blockId)) blockToFrag.set(b.blockId, frag.path);
    }
  }

  const files = (await vault.list()).filter(f => f.toLowerCase().endsWith('.md'));
  const filesChanged: string[] = [];
  let linksRewritten = 0;

  for (const filePath of files) {
    const content = await vault.read(filePath);
    const tokens = tokenize(content);
    const links = parseLinks(content, tokens);
    const edits: { start: number; end: number; replacement: string }[] = [];

    for (const link of links) {
      if (normalizePath(link.path) !== notePath) continue;
      let newPath = primaryPath;
      let heading = link.heading;
      let blockRef = link.blockRef;
      if (link.blockRef) {
        const frag = blockToFrag.get(link.blockRef);
        if (frag) newPath = frag;
        else blockRef = null; // block not found in any fragment: drop ref, point at primary
      } else if (link.heading) {
        const frag = headingToFrag.get(link.heading);
        if (frag) newPath = frag;
        else heading = null; // heading not found: point at primary without heading
      }
      const replacement = renderLink(link.kind, newPath, link.alias, heading, blockRef);
      if (replacement !== link.raw) {
        edits.push({ start: link.start, end: link.end, replacement });
        linksRewritten++;
      }
    }

    if (edits.length === 0) continue;
    edits.sort((a, b) => b.start - a.start);
    let out = content;
    for (const e of edits) out = out.slice(0, e.start) + e.replacement + out.slice(e.end);
    await vault.write(filePath, out);
    filesChanged.push(filePath);
  }

  return { filesChanged, linksRewritten };
}
