export interface Transport {
  complete(prompt: string): Promise<string>;
}

export interface OllamaOptions {
  baseUrl?: string;   // default http://localhost:11434
  model?: string;     // default 'llama3.2'
  timeoutMs?: number; // default 30000
}

export class OllamaTransport implements Transport {
  constructor(private opts: OllamaOptions = {}) {}
  async complete(prompt: string): Promise<string> {
    const base = this.opts.baseUrl ?? 'http://localhost:11434';
    const model = this.opts.model ?? 'llama3.2';
    const timeout = this.opts.timeoutMs ?? 30000;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      const res = await fetch(`${base}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, prompt, stream: false }),
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`Ollama error ${res.status}: ${await res.text()}`);
      const data = await res.json() as { response?: string };
      return data.response ?? '';
    } finally {
      clearTimeout(timer);
    }
  }
}

export class MockTransport implements Transport {
  constructor(private responses: string[] | ((prompt: string) => string)) {}
  private i = 0;
  async complete(prompt: string): Promise<string> {
    if (typeof this.responses === 'function') return this.responses(prompt);
    const r = this.responses[this.i % this.responses.length];
    this.i++;
    return r;
  }
}

export interface SegmentInput { index: number; title: string; text: string; }

export async function nameSegments(transport: Transport, segments: SegmentInput[]): Promise<string[]> {
  const out: string[] = [];
  for (const s of segments) {
    const prompt = `Name this note segment with a short title (2-6 words, no quotes).\n\n${s.text.slice(0, 1500)}\n\nTitle:`;
    const raw = await transport.complete(prompt);
    const cleaned = raw.split('\n')[0].trim().replace(/^["']|["']$/g, '').slice(0, 80);
    out.push(cleaned || s.title);
  }
  return out;
}

export async function rewriteTransition(transport: Transport, before: string, after: string): Promise<string> {
  const prompt = `Rewrite the transition between these two paragraphs so the second flows from the first. Return only the rewritten second paragraph.\n\nBefore: ${before.slice(0, 800)}\n\nAfter: ${after.slice(0, 800)}\n\nRewritten:`;
  const raw = await transport.complete(prompt);
  const cleaned = raw.trim();
  return cleaned || after;
}
