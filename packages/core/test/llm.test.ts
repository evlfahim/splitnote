import { describe, it, expect } from 'vitest';
import { MockTransport, OllamaTransport, nameSegments, rewriteTransition, type Transport } from '../src/llm';

describe('llm', () => {
  it('MockTransport returns queued responses', async () => {
    const t = new MockTransport(['Alpha', 'Beta']);
    expect(await t.complete('p1')).toBe('Alpha');
    expect(await t.complete('p2')).toBe('Beta');
    expect(await t.complete('p3')).toBe('Alpha'); // wraps
  });

  it('MockTransport supports function responses', async () => {
    const t = new MockTransport((p) => `echo:${p.length}`);
    expect(await t.complete('hello')).toBe('echo:5');
  });

  it('nameSegments uses transport and falls back to original title', async () => {
    const t = new MockTransport(() => '  "Better Title"\n');
    const names = await nameSegments(t, [{ index: 0, title: 'Old', text: 'some text' }]);
    expect(names).toEqual(['Better Title']);
    const empty = new MockTransport(() => '');
    const names2 = await nameSegments(empty, [{ index: 0, title: 'Fallback', text: 'x' }]);
    expect(names2).toEqual(['Fallback']);
  });

  it('rewriteTransition returns cleaned rewrite and falls back', async () => {
    const t = new MockTransport(() => '  New transition text  ');
    expect(await rewriteTransition(t, 'before', 'after')).toBe('New transition text');
    const empty = new MockTransport(() => '   ');
    expect(await rewriteTransition(empty, 'b', 'keep-me')).toBe('keep-me');
  });

  it('OllamaTransport is a Transport without network at construction', () => {
    const t: Transport = new OllamaTransport({ model: 'test' });
    expect(typeof t.complete).toBe('function');
  });
});
