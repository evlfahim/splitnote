# Changelog

## 0.1.0

Initial release.

- Topic drift detection: heading/frontmatter boundaries + sliding-window TF-IDF cosine valley detection, ranked cut points with confidence scores.
- Optional Ollama LLM pass (behind a `Transport` interface, mocked in tests) for segment naming and transition rewrites.
- Offset-tracking markdown tokenizer (frontmatter, fenced code, headings, paragraphs, list items, `^block-id` anchors).
- Wikilink/embed parser: `[[Note]]`, `[[Note|alias]]`, `![[Note#heading]]`, `[[Note#^block-id]]`, nested paths; code fences and frontmatter excluded.
- Vault indexer: path/alias resolution, backlink map, unresolved-link flagging.
- Split writer: block-range moves, filename template, collision dedupe, frontmatter/tag inheritance.
- Vault-wide link repair with aliases preserved.
- Redirect stub generation (`splitnote-redirect` frontmatter).
- Transaction log and byte-identical `undo`.
- CLI: `scan`, `propose`, `split`, `undo`, `report` with `--vault`, `--dry-run`, `--json`, `--min-words`, `--model`.
- Audit report (markdown + JSON): ranked candidates, dangling links, redirect stubs, fragment collisions, oversized-note list.
- `SplitNoteCore` plugin-facing API with injectable `VaultAdapter`, progress events and cancellation.
- Obsidian plugin shell: settings tab, Split note command, diff-preview modal.
- Scale test: 200 synthetic notes, runtime budget, zero dangling links, correct undo.
