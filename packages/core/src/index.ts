export const CORE_VERSION = '0.1.0';
export interface VaultAdapter {
  read(path: string): Promise<string>;
  write(path: string, content: string): Promise<void>;
  exists(path: string): Promise<boolean>;
  list(prefix?: string): Promise<string[]>;
  rename(from: string, to: string): Promise<void>;
  delete?(path: string): Promise<void>;
}
export interface SplitNoteConfig {
  minWords?: number;
  filenameTemplate?: string;
}
export function placeholder(): string { return CORE_VERSION; }
export * from './tokenizer';
export * from './links';
export * from './indexer';
export * from './segment';
export * from './llm';
export * from './writer';
export * from './repair';
export * from './redirect';
export * from './transaction';
export * from './edits';
export * from './report';
export * from './core';
