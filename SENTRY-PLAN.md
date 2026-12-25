# SplitNote

> A local-first note splitter that finds notes which drifted past one topic, proposes cuts, then repairs every backlink, embed and block-reference across the vault and leaves a redirect stub behind — so splitting never orphans a link.

Task: SplitNote: local-first note splitter that finds notes which grew past one topic, proposes cuts, rewrites every backlink/embed and leaves a redirect stub; better than link/merge tools by repairing links instead of orphaning them, later an Obsidian plugin #productivity #obsidian #web _(idea from Jarvis)_

## Why it is better than what exists
- Obsidian's rename/merge and manual cut-paste workflows: they leave dangling links and unresolved references, SplitNote rewrites them to the fragment that actually contains the target
- jimnoneill/obsidian-umbra: great at mining daily notes into concept notes, but it only adds new links — it never repairs the vault's existing backlinks/embeds or leaves redirects when a note moves
- ponnasakheng15-byte/Folio: has a Write/Split pane split, but no semantic segmentation, no link repair, no undo
- cloud-API summariser tools: needs an account and leaks personal notes; SplitNote's default segmenter is pure local heuristics with an optional Ollama adapter
- one-shot 'split this note' scripts: no dry-run diff, no transaction log, no way to audit or revert

## Features
- Topic drift detection without any model: heading/frontmatter signals plus sliding-window lexical cohesion (TF-IDF cosine between adjacent paragraph windows) yields ranked cut points with a confidence score per candidate
- Optional local LLM pass (Ollama over fetch, any model) that names segments and rewrites awkward transitions — fully skippable, and mocked in tests so the suite runs offline
- Full wikilink grammar awareness: [[Note]], [[Note|alias]], ![[Note#heading]], [[Note#^block-id]], nested paths, plus links inside code fences and frontmatter that must NOT be rewritten
- Link repair, not orphaning: note-level links point to the primary fragment, block/heading-level links point to whichever fragment contains that block, aliases and display text preserved
- Redirect stub left in the original file with `splitnote-redirect` frontmatter and a body listing both fragments, so old links, bookmarks and search hits still resolve
- Dry-run mode with a unified diff of every file it would touch, and `--json` output for machine consumers
- Transaction log: every split is recorded and `splitnote undo` restores the vault byte-identically (verified by test)
- Audit report: split candidates ranked by score, dangling-link count, redirect stubs, fragment collisions, and a 'notes still too big' list
- Injectable VaultAdapter (node:fs for CLI, Obsidian Vault for the plugin) so the core has zero UI and zero Obsidian imports
- Progress/event callbacks and a cancellable run, so a plugin can show a live preview modal instead of freezing the app
- Idempotent + collision-safe fragment naming (`Note — Topic`, `Note — Topic 2`) with configurable filename template
- Frontmatter/tag inheritance rules: tags, aliases and custom properties copied to fragments or kept on the parent, per config

## Stack
TypeScript + Node (ESM), zero runtime deps in core; vitest for tests, tsup for builds, commander for the CLI; markdown handled by a hand-rolled offset-tracking tokenizer (no heavy parser) so link positions survive edits; optional Ollama via global fetch; Obsidian plugin built with esbuild to a single main.js

## Becoming a plugin
Repo is a two-package workspace: `packages/core` (pure TS, no Obsidian/fs imports — talks to the vault only through a `VaultAdapter` interface with read/write/rename/exists/list and emits progress events) and two thin shells: `packages/cli` (node:fs adapter + commander) and `packages/obsidian` (adapts Obsidian's `Vault` + `MetadataCache` to the same interface, adds a settings tab, a 'Split note' command, and a diff-preview modal that calls `core.propose()` then `core.apply()`). The plugin is just another adapter, so core stays testable headlessly and the same build ships to Obsidian's plugins folder via `npm run build:plugin`.

## Steps
- [x] 1. Scaffold the workspace: `packages/core`, `packages/cli`, `packages/obsidian`, root tsconfig, vitest, tsup, and a `fixtures/vault/` with 6 hand-written messy notes; verify with `npm test` and `npm run build`.
- [x] 2. Write the offset-tracking markdown tokenizer (frontmatter, fenced code, headings, paragraphs, list items, `^block-id` anchors) and snapshot-test it against every fixture note; verify with `npm test -- tokenizer`.
- [x] 3. Implement the wikilink/embed parser over the tokenizer output, recording path, alias, heading, block-ref, kind (link vs embed) and absolute offsets; verify with `npm test -- links` including a code-fence negative case.
- [x] 4. Build the vault indexer: resolve note paths and aliases, build the backlink map, flag unresolved links; verify with `npm test -- index` asserting exact backlink counts for the fixtures.
- [x] 5. Implement the heuristic topic segmenter (heading/frontmatter boundaries + sliding-window TF-IDF cosine valley detection) returning ranked cut points with confidence; verify with `npm test -- segment` asserting the 4-topic fixture yields >=3 segments and a single-topic note yields 0.
- [x] 6. Add the optional Ollama adapter behind a `Transport` interface with an offline mock, used only for segment naming and transition rewrites; verify with `npm test -- llm` running fully offline.
- [x] 7. Implement the split writer: move block ranges into fragment notes, apply filename template, dedupe collisions, apply frontmatter/tag inheritance rules; verify with `npm test -- writer` comparing generated files to committed snapshots.
- [x] 8. Implement link repair across the whole vault: note-level links to the primary fragment, block/heading-level links to the containing fragment, aliases preserved, code fences skipped; verify with `npm test -- repair` asserting zero dangling links after a split.
- [x] 9. Implement redirect stub generation plus the transaction log and `undo`; verify with `npm test -- undo` asserting the vault is byte-identical after split-then-undo.
- [x] 10. Build the CLI (`scan`, `propose`, `split`, `undo`, `report`) with `--vault`, `--dry-run`, `--json`, `--min-words`, `--model`; verify by exec'ing the built CLI against `fixtures/vault` and diffing its output.
- [x] 11. Implement the audit report (ranked candidates, dangling links, redirect stubs, fragment collisions, oversized-note list) in both markdown and JSON; verify with `npm test -- report`.
- [x] 12. Extract the plugin-facing surface: `SplitNoteCore` class with injectable `VaultAdapter`, progress events and cancellation; verify with `npm test -- core` using an in-memory adapter and asserting no `node:fs` import leaks into core.
- [x] 13. Build the Obsidian shell: `manifest.json`, `main.ts`, settings tab, 'Split note' command and diff-preview modal wired to the core API; verify with `npm run build:plugin` and a script asserting manifest fields and that main.js contains no `node:fs`.
- [x] 14. Add a scale test: generate 200 synthetic multi-topic notes, run a full split, and assert runtime under a set budget, zero dangling links, and correct undo; verify with `npm test -- scale`.
- [x] 15. Write the README: what SplitNote does, quick start for the CLI, config reference, the link-repair rules, how to run the test suite, and a section turning it into an Obsidian plugin (adapter wiring, build command, install path) plus known limitations.
- [x] 16. Make dry-run and apply share one edit-generation path so the diff includes vault-wide link rewrites and the exact stub frontmatter that gets written
- [ ] 17. Make applySplit use the same parentContent/redirect-stub builder as dry-run/propose so applied stubs keep inherited frontmatter.
- [ ] 18. Pass parentFrontmatter into buildRedirectStub during applySplit so parent tags/aliases/custom are actually kept (matching README and propose output)
- [ ] 19. Extend dry-run to diff all vault files that would be rewritten (backlinks/embeds), not just fragments and the parent stub.
