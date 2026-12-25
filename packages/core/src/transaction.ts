import type { VaultAdapter } from './index';
import type { SplitPlan } from './writer';
import { buildEditPlan } from './edits';

export interface TransactionFile {
  path: string;
  before: string | null; // null = file did not exist before the split
  after: string;
}

export interface SplitTransaction {
  id: string;
  timestamp: string;
  notePath: string;
  files: TransactionFile[];
}

export interface ApplySplitOptions {
  notePath: string;
  plan: SplitPlan;
  primaryPath?: string;
  logPath?: string; // default '.splitnote/transactions.json'
  parentFrontmatter?: string[]; // explicit override; defaults to plan.parentFrontmatter
}

const DEFAULT_LOG = '.splitnote/transactions.json';

async function readLog(vault: VaultAdapter, logPath: string): Promise<SplitTransaction[]> {
  if (!(await vault.exists(logPath))) return [];
  try {
    const raw = await vault.read(logPath);
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeLog(vault: VaultAdapter, logPath: string, txs: SplitTransaction[]): Promise<void> {
  if (txs.length === 0) {
    if (vault.delete) await vault.delete(logPath);
    return;
  }
  await vault.write(logPath, JSON.stringify(txs, null, 2));
}

export async function applySplit(vault: VaultAdapter, opts: ApplySplitOptions): Promise<SplitTransaction> {
  const logPath = opts.logPath ?? DEFAULT_LOG;
  const notePath = opts.notePath.replace(/\.md$/i, '');

  // single edit-generation path: same plan used by dry-run
  const editPlan = await buildEditPlan(vault, notePath, opts.plan, { primaryPath: opts.primaryPath, parentFrontmatter: opts.parentFrontmatter });
  const files: TransactionFile[] = [];

  for (const e of editPlan.files) {
    await vault.write(e.path, e.after);
    files.push({ path: e.path, before: e.before, after: e.after });
  }

  const tx: SplitTransaction = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: new Date().toISOString(),
    notePath,
    files,
  };
  const log = await readLog(vault, logPath);
  log.push(tx);
  await writeLog(vault, logPath, log);
  return tx;
}

export async function undoLast(vault: VaultAdapter, logPath: string = DEFAULT_LOG): Promise<SplitTransaction | null> {
  const log = await readLog(vault, logPath);
  if (log.length === 0) return null;
  const tx = log.pop()!;
  for (const f of tx.files) {
    if (f.before === null) {
      if (vault.delete) await vault.delete(f.path);
      else throw new Error('VaultAdapter.delete is required to undo a split that created files');
    } else {
      await vault.write(f.path, f.before);
    }
  }
  await writeLog(vault, logPath, log);
  return tx;
}
