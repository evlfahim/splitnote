import type { VaultAdapter } from './index';
import { buildIndex } from './indexer';
import { segment } from './segment';

export interface ReportOptions {
  minWords?: number;      // candidate threshold (default 30)
  oversizedWords?: number; // oversized threshold (default 200)
}

export interface CandidateInfo {
  path: string;
  wordCount: number;
  segments: number;
  cuts: number;
  topConfidence: number;
  score: number;
}

export interface DanglingLinkInfo {
  source: string;
  target: string;
}

export interface CollisionInfo {
  basename: string;
  paths: string[];
}

export interface AuditReport {
  totalNotes: number;
  candidates: CandidateInfo[];
  danglingLinks: DanglingLinkInfo[];
  redirectStubs: string[];
  fragmentCollisions: CollisionInfo[];
  oversizedNotes: { path: string; wordCount: number }[];
}

const REDIRECT_RE = /^---[\s\S]*?splitnote-redirect:\s*true[\s\S]*?---/m;

export async function buildReport(vault: VaultAdapter, opts: ReportOptions = {}): Promise<AuditReport> {
  const minWords = opts.minWords ?? 30;
  const oversizedWords = opts.oversizedWords ?? 200;
  const index = await buildIndex(vault);

  const candidates: CandidateInfo[] = [];
  for (const note of index.notes.values()) {
    const content = await vault.read(note.filePath);
    const { cutPoints, segments } = segment(content, { minWords });
    if (segments.length > 1) {
      const topConfidence = cutPoints.length ? Math.max(...cutPoints.map(c => c.confidence)) : 0;
      candidates.push({
        path: note.path,
        wordCount: note.wordCount,
        segments: segments.length,
        cuts: cutPoints.length,
        topConfidence,
        score: topConfidence * segments.length,
      });
    }
  }
  candidates.sort((a, b) => b.score - a.score || b.segments - a.segments);

  const danglingLinks: DanglingLinkInfo[] = index.unresolved.map(u => ({ source: u.source, target: u.link.path }));

  const redirectStubs: string[] = [];
  for (const note of index.notes.values()) {
    const content = await vault.read(note.filePath);
    if (REDIRECT_RE.test(content)) redirectStubs.push(note.path);
  }

  // collisions: basenames shared by more than one note (ambiguous links)
  const byBasename = new Map<string, string[]>();
  for (const note of index.notes.values()) {
    const base = note.title.toLowerCase();
    const arr = byBasename.get(base) ?? [];
    arr.push(note.path);
    byBasename.set(base, arr);
  }
  const fragmentCollisions: CollisionInfo[] = [];
  for (const [basename, paths] of byBasename) {
    if (paths.length > 1) fragmentCollisions.push({ basename, paths: paths.sort() });
  }
  fragmentCollisions.sort((a, b) => a.basename.localeCompare(b.basename));

  const oversizedNotes = [...index.notes.values()]
    .filter(n => n.wordCount >= oversizedWords)
    .map(n => ({ path: n.path, wordCount: n.wordCount }))
    .sort((a, b) => b.wordCount - a.wordCount);

  return { totalNotes: index.notes.size, candidates, danglingLinks, redirectStubs, fragmentCollisions, oversizedNotes };
}

export function renderReportMarkdown(report: AuditReport): string {
  const out: string[] = ['SplitNote audit report', ''];
  out.push(`Notes: ${report.totalNotes}`, '');
  out.push(`Candidates (${report.candidates.length}):`);
  for (const c of report.candidates) {
    out.push(`  ${c.path} — ${c.segments} segments, ${c.cuts} cuts (top confidence ${c.topConfidence.toFixed(2)}, score ${c.score.toFixed(2)})`);
  }
  out.push('', `Dangling links: ${report.danglingLinks.length}`);
  for (const d of report.danglingLinks) out.push(`  ${d.source} -> ${d.target}`);
  out.push('', `Redirect stubs: ${report.redirectStubs.length}`);
  for (const s of report.redirectStubs) out.push(`  ${s}`);
  out.push('', `Fragment collisions: ${report.fragmentCollisions.length}`);
  for (const c of report.fragmentCollisions) out.push(`  ${c.basename}: ${c.paths.join(', ')}`);
  out.push('', `Notes still too big: ${report.oversizedNotes.length}`);
  for (const o of report.oversizedNotes) out.push(`  ${o.path} (${o.wordCount} words)`);
  return out.join('\n') + '\n';
}
