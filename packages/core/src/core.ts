import type { VaultAdapter } from './index';
import { buildIndex, type VaultIndex } from './indexer';
import { segment } from './segment';
import { buildSplitPlan, type SplitPlan } from './writer';
import { applySplit, undoLast, type SplitTransaction } from './transaction';
import { buildReport, type AuditReport, type ReportOptions } from './report';
import { buildRedirectStub } from './redirect';

export type CoreEventType = 'progress' | 'log';

export interface CoreEvent {
  type: CoreEventType;
  stage: string;
  message: string;
  percent?: number;
}

export class CancelledError extends Error {
  constructor() { super('SplitNote operation cancelled'); this.name = 'CancelledError'; }
}

export interface SplitNoteCoreOptions {
  vault: VaultAdapter;
  onEvent?: (event: CoreEvent) => void;
  signal?: AbortSignal;
}

export interface ScanCandidate {
  path: string;
  wordCount: number;
  segments: number;
  cuts: number;
  topConfidence: number;
}

export interface ScanResult {
  candidates: ScanCandidate[];
  unresolvedLinks: number;
}

export interface ProposeResult {
  notePath: string;
  plan: SplitPlan;
  parentStub: string;
  singleSegment: boolean;
}

export interface DryRunFile {
  path: string;
  before: string | null;
  after: string;
}

export interface SplitResult {
  notePath: string;
  split: boolean;
  dryRun: boolean;
  transactionId?: string;
  fragments: string[];
  files?: DryRunFile[];
  reason?: string;
}

export interface SplitOptions {
  minWords?: number;
  dryRun?: boolean;
  existingPaths?: Set<string>;
}

export class SplitNoteCore {
  private vault: VaultAdapter;
  private onEvent?: (event: CoreEvent) => void;
  private controller: AbortController;
  private externalSignal?: AbortSignal;

  constructor(opts: SplitNoteCoreOptions) {
    this.vault = opts.vault;
    this.onEvent = opts.onEvent;
    this.controller = new AbortController();
    this.externalSignal = opts.signal;
    if (opts.signal) {
      if (opts.signal.aborted) this.controller.abort();
      else opts.signal.addEventListener('abort', () => this.controller.abort(), { once: true });
    }
  }

  cancel(): void { this.controller.abort(); }

  private check(): void {
    if (this.controller.signal.aborted) throw new CancelledError();
  }

  private emit(stage: string, message: string, percent?: number): void {
    this.onEvent?.({ type: 'progress', stage, message, percent });
  }

  private async listMarkdown(): Promise<string[]> {
    return (await this.vault.list()).filter(f => f.toLowerCase().endsWith('.md'));
  }

  private async existingPaths(): Promise<Set<string>> {
    return new Set((await this.listMarkdown()).map(f => f.replace(/\.md$/i, '')));
  }

  async scan(opts: { minWords?: number } = {}): Promise<ScanResult> {
    this.check();
    this.emit('scan', 'Indexing vault…', 0);
    const index: VaultIndex = await buildIndex(this.vault);
    this.check();
    this.emit('scan', 'Segmenting notes…', 0.4);
    const candidates: ScanCandidate[] = [];
    const notes = [...index.notes.values()];
    for (let i = 0; i < notes.length; i++) {
      this.check();
      const note = notes[i];
      const content = await this.vault.read(note.filePath);
      const { cutPoints, segments } = segment(content, { minWords: opts.minWords });
      if (segments.length > 1) {
        candidates.push({
          path: note.path,
          wordCount: note.wordCount,
          segments: segments.length,
          cuts: cutPoints.length,
          topConfidence: Math.max(0, ...cutPoints.map(c => c.confidence)),
        });
      }
      this.emit('scan', `Scanned ${note.path}`, 0.4 + 0.6 * ((i + 1) / Math.max(1, notes.length)));
    }
    candidates.sort((a, b) => b.segments - a.segments || b.wordCount - a.wordCount);
    this.emit('scan', 'Scan complete', 1);
    return { candidates, unresolvedLinks: index.unresolved.length };
  }

  async propose(notePath: string, opts: { minWords?: number } = {}): Promise<ProposeResult> {
    this.check();
    const norm = notePath.replace(/\.md$/i, '');
    const filePath = norm + '.md';
    if (!(await this.vault.exists(filePath))) throw new Error(`Note not found: ${filePath}`);
    this.emit('propose', 'Reading note…', 0.1);
    const source = await this.vault.read(filePath);
    this.check();
    this.emit('propose', 'Segmenting…', 0.4);
    const existing = await this.existingPaths();
    const plan = buildSplitPlan(source, norm, { minWords: opts.minWords, existingPaths: existing });
    this.check();
    this.emit('propose', 'Rendering parent stub…', 0.8);
    const parentStub = buildRedirectStub({ notePath: norm, fragments: plan.fragments });
    this.emit('propose', 'Proposed', 1);
    return { notePath: norm, plan, parentStub, singleSegment: plan.fragments.length <= 1 };
  }

  async split(notePath: string, opts: SplitOptions = {}): Promise<SplitResult> {
    this.check();
    const norm = notePath.replace(/\.md$/i, '');
    const filePath = norm + '.md';
    if (!(await this.vault.exists(filePath))) throw new Error(`Note not found: ${filePath}`);
    this.emit('split', 'Reading note…', 0.05);
    const source = await this.vault.read(filePath);
    this.check();
    this.emit('split', 'Segmenting…', 0.2);
    const existing = opts.existingPaths ?? await this.existingPaths();
    const plan = buildSplitPlan(source, norm, { minWords: opts.minWords, existingPaths: existing });
    this.check();
    if (plan.fragments.length <= 1) {
      this.emit('split', 'Single-topic note', 1);
      return { notePath: norm, split: false, dryRun: !!opts.dryRun, fragments: [], reason: 'single-segment note' };
    }
    if (opts.dryRun) {
      this.emit('split', 'Building diff…', 0.6);
      const files: DryRunFile[] = [];
      for (const frag of plan.fragments) {
        const p = frag.path + '.md';
        files.push({ path: p, before: (await this.vault.exists(p)) ? await this.vault.read(p) : null, after: frag.content });
      }
      const stub = buildRedirectStub({ notePath: norm, fragments: plan.fragments });
      files.push({ path: filePath, before: source, after: stub });
      this.emit('split', 'Dry run complete', 1);
      return { notePath: norm, split: false, dryRun: true, fragments: plan.fragments.map(f => f.path), files };
    }
    this.emit('split', 'Writing fragments…', 0.5);
    const tx = await applySplit(this.vault, { notePath: norm, plan });
    this.check();
    this.emit('split', 'Split complete', 1);
    return { notePath: norm, split: true, dryRun: false, transactionId: tx.id, fragments: plan.fragments.map(f => f.path) };
  }

  async undo(): Promise<SplitTransaction | null> {
    this.check();
    this.emit('undo', 'Restoring last transaction…', 0.5);
    const tx = await undoLast(this.vault);
    this.emit('undo', tx ? 'Undone' : 'Nothing to undo', 1);
    return tx;
  }

  async report(opts: ReportOptions = {}): Promise<AuditReport> {
    this.check();
    this.emit('report', 'Building audit report…', 0.3);
    const report = await buildReport(this.vault, opts);
    this.check();
    this.emit('report', 'Report complete', 1);
    return report;
  }
}
