import { Plugin, PluginSettingTab, Setting, Modal, Notice, TFile, Vault } from 'obsidian';
import { SplitNoteCore, type VaultAdapter, type ProposeResult, type DryRunFile } from '@splitnote/core';

interface SplitNoteSettings {
  minWords: number;
  filenameTemplate: string;
}

const DEFAULT_SETTINGS: SplitNoteSettings = { minWords: 200, filenameTemplate: '{note} — {topic}' };

class ObsidianVaultAdapter implements VaultAdapter {
  constructor(private vault: Vault) {}
  async read(path: string): Promise<string> { return await this.vault.read(this.file(path)); }
  async write(path: string, content: string): Promise<void> {
    const f = this.vault.getAbstractFileByPath(path);
    if (f instanceof TFile) await this.vault.modify(f, content);
    else await this.vault.create(path, content);
  }
  async exists(path: string): Promise<boolean> { return this.vault.getAbstractFileByPath(path) !== null; }
  async list(prefix = ''): Promise<string[]> {
    return this.vault.getMarkdownFiles().map(f => f.path).filter(p => p.startsWith(prefix)).sort();
  }
  async rename(from: string, to: string): Promise<void> {
    const f = this.file(from);
    await this.vault.rename(f, to);
  }
  async delete(path: string): Promise<void> {
    const f = this.vault.getAbstractFileByPath(path);
    if (f) await this.vault.delete(f);
  }
  private file(path: string): TFile {
    const f = this.vault.getAbstractFileByPath(path);
    if (!(f instanceof TFile)) throw new Error(`Not found: ${path}`);
    return f;
  }
}

function renderDiff(files: DryRunFile[]): string {
  const lines: string[] = [];
  for (const f of files) {
    lines.push(`--- ${f.path}`);
    if (f.before === null) lines.push('+++ (new file)');
    else lines.push('+++ after');
    const before = (f.before ?? '').split('\n');
    const after = f.after.split('\n');
    const max = Math.max(before.length, after.length);
    for (let i = 0; i < max; i++) {
      const b = before[i], a = after[i];
      if (b === a) { if (a !== undefined) lines.push('  ' + a); continue; }
      if (b !== undefined && b !== a) lines.push('- ' + b);
      if (a !== undefined && a !== b) lines.push('+ ' + a);
    }
  }
  return lines.join('\n');
}

class DiffPreviewModal extends Modal {
  private result: ProposeResult;
  private core: SplitNoteCore;
  private onApplied: () => void;
  constructor(app: any, core: SplitNoteCore, result: ProposeResult, onApplied: () => void) {
    super(app);
    this.core = core;
    this.result = result;
    this.onApplied = onApplied;
  }
  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl('h2', { text: `Split: ${this.result.notePath}` });
    if (this.result.singleSegment) {
      contentEl.createEl('p', { text: 'This note looks single-topic — nothing to split.' });
      return;
    }
    contentEl.createEl('p', { text: `${this.result.plan.fragments.length} fragments: ${this.result.plan.fragments.map(f => f.path).join(', ')}` });
    const pre = contentEl.createEl('pre');
    pre.style.maxHeight = '50vh';
    pre.style.overflow = 'auto';
    pre.style.fontSize = '11px';
    pre.textContent = renderDiff(this.result.files.length > 0 ? this.result.files : [
      ...this.result.plan.fragments.map(f => ({ path: f.path + '.md', before: null, after: f.content })),
      { path: this.result.notePath + '.md', before: null, after: this.result.parentStub },
    ]);
    const btnRow = contentEl.createDiv({ cls: 'splitnote-btn-row' });
    btnRow.style.display = 'flex';
    btnRow.style.gap = '8px';
    btnRow.style.marginTop = '12px';
    const apply = btnRow.createEl('button', { text: 'Apply split' });
    apply.addEventListener('click', () => { void this.apply(); });
    const cancel = btnRow.createEl('button', { text: 'Cancel' });
    cancel.addEventListener('click', () => this.close());
  }
  private async apply() {
    try {
      await this.core.split(this.result.notePath);
      new Notice(`SplitNote: split "${this.result.notePath}"`);
      this.onApplied();
      this.close();
    } catch (err) {
      new Notice(`SplitNote failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  onClose() { this.contentEl.empty(); }
}

class SplitNoteSettingTab extends PluginSettingTab {
  plugin: SplitNotePlugin;
  constructor(app: any, plugin: SplitNotePlugin) { super(app, plugin); this.plugin = plugin; }
  display() {
    const { containerEl } = this;
    containerEl.empty();
    new Setting(containerEl).setName('Minimum words per note').setDesc('Notes below this word count are skipped.')
      .addText(t => t.setValue(String(this.plugin.settings.minWords)).onChange(async v => {
        const n = parseInt(v, 10);
        if (!isNaN(n) && n >= 0) { this.plugin.settings.minWords = n; await this.plugin.saveSettings(); }
      }));
    new Setting(containerEl).setName('Filename template').setDesc('Template for fragment filenames, e.g. "{note} — {topic}".')
      .addText(t => t.setValue(this.plugin.settings.filenameTemplate).onChange(async v => {
        this.plugin.settings.filenameTemplate = v; await this.plugin.saveSettings();
      }));
  }
}

export default class SplitNotePlugin extends Plugin {
  settings: SplitNoteSettings = { ...DEFAULT_SETTINGS };

  async onload() {
    await this.loadSettings();
    this.addSettingTab(new SplitNoteSettingTab(this.app, this));
    this.addCommand({
      id: 'split-note',
      name: 'Split note',
      callback: () => { void this.splitActiveNote(); },
    });
  }

  async onunload() {}

  async loadSettings() { this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData()); }
  async saveSettings() { await this.saveData(this.settings); }

  private makeCore(): SplitNoteCore {
    return new SplitNoteCore({ vault: new ObsidianVaultAdapter(this.app.vault) });
  }

  private async splitActiveNote() {
    const file = this.app.workspace.getActiveFile();
    if (!file) { new Notice('SplitNote: no active note'); return; }
    const core = this.makeCore();
    try {
      const result = await core.propose(file.path.replace(/\.md$/i, ''), { minWords: this.settings.minWords });
      new DiffPreviewModal(this.app, core, result, () => {}).open();
    } catch (err) {
      new Notice(`SplitNote: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
}
