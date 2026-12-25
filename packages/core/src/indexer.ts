import type { VaultAdapter } from './index';
import { tokenize } from './tokenizer';
import { parseLinks, type Wikilink } from './links';

export interface NoteInfo {
  path: string;        // vault-relative path without extension
  filePath: string;    // vault-relative path with extension
  title: string;       // basename without extension
  aliases: string[];
  tags: string[];
  wordCount: number;
}

export interface ResolvedLink {
  source: string;      // source note path (no ext)
  link: Wikilink;
  target: string | null; // resolved note path (no ext), null if unresolved
}

export interface VaultIndex {
  notes: Map<string, NoteInfo>;          // key: path (no ext)
  byAlias: Map<string, string>;          // alias (lowercase) -> path
  backlinks: Map<string, ResolvedLink[]>; // target path -> links pointing at it
  unresolved: ResolvedLink[];
  links: ResolvedLink[];
}

function normalizePath(p: string): string {
  return p.replace(/\\/g, '/').replace(/\.md$/i, '').replace(/^\.\//, '').replace(/\/+$/, '').trim();
}

function parseFrontmatterList(raw: string, key: string): string[] {
  const lines = raw.split('\n');
  const out: string[] = [];
  let inList = false;
  for (const line of lines) {
    const m = line.match(new RegExp(`^${key}:\\s*(.*)$`));
    if (m) {
      const rest = m[1].trim();
      if (rest.startsWith('[') && rest.endsWith(']')) {
        const inner = rest.slice(1, -1);
        for (const item of inner.split(',')) {
          const v = item.trim().replace(/^["']|["']$/g, '');
          if (v) out.push(v);
        }
      } else if (rest) {
        out.push(rest.replace(/^["']|["']$/g, ''));
      } else {
        inList = true;
      }
      continue;
    }
    if (inList) {
      const item = line.match(/^\s*-\s*(.*)$/);
      if (item) {
        const v = item[1].trim().replace(/^["']|["']$/g, '');
        if (v) out.push(v);
        continue;
      }
      inList = false;
    }
  }
  return out;
}

function wordCount(text: string): number {
  return text.split(/\s+/).filter(w => /[\p{L}\p{N}]/u.test(w)).length;
}

export async function buildIndex(vault: VaultAdapter): Promise<VaultIndex> {
  const files = (await vault.list()).filter(f => f.toLowerCase().endsWith('.md'));
  const notes = new Map<string, NoteInfo>();
  const contents = new Map<string, string>();

  for (const filePath of files) {
    const content = await vault.read(filePath);
    contents.set(filePath, content);
    const path = normalizePath(filePath);
    const fm = tokenize(content).frontmatter;
    const aliases = fm ? parseFrontmatterList(fm.raw, 'aliases') : [];
    const tags = fm ? parseFrontmatterList(fm.raw, 'tags') : [];
    const title = path.split('/').pop() ?? path;
    notes.set(path, { path, filePath, title, aliases, tags, wordCount: wordCount(content) });
  }

  const byAlias = new Map<string, string>();
  for (const note of notes.values()) {
    for (const a of note.aliases) byAlias.set(a.toLowerCase(), note.path);
  }

  const resolve = (rawPath: string): string | null => {
    const target = normalizePath(rawPath);
    if (!target) return null;
    if (notes.has(target)) return target;
    // basename match
    const base = target.split('/').pop()!.toLowerCase();
    const matches: string[] = [];
    for (const p of notes.keys()) {
      if (p.split('/').pop()!.toLowerCase() === base) matches.push(p);
    }
    if (matches.length === 1) return matches[0];
    const aliasHit = byAlias.get(target.toLowerCase());
    if (aliasHit) return aliasHit;
    return null;
  };

  const links: ResolvedLink[] = [];
  const backlinks = new Map<string, ResolvedLink[]>();
  const unresolved: ResolvedLink[] = [];

  for (const [filePath, content] of contents) {
    const source = normalizePath(filePath);
    const tokens = tokenize(content);
    const parsed = parseLinks(content, tokens);
    for (const link of parsed) {
      const target = resolve(link.path);
      const rl: ResolvedLink = { source, link, target };
      links.push(rl);
      if (target) {
        const arr = backlinks.get(target) ?? [];
        arr.push(rl);
        backlinks.set(target, arr);
      } else {
        unresolved.push(rl);
      }
    }
  }

  return { notes, byAlias, backlinks, unresolved, links };
}
