import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { root, userConfig } from './config.js';
import type { FeedItem } from './sources.js';

const Candidate = z.object({
  text: z.string().min(40).max(350),
  sourceId: z.string(),
  topic: z.string(),
  claims: z
    .array(
      z.object({ claim: z.string(), sourceId: z.string(), supportingExcerpt: z.string().min(3) }),
    )
    .min(1),
});
const Drafts = z.object({ candidates: z.array(Candidate).max(3) });
export type Draft = z.infer<typeof Candidate>;
async function gemini(
  prompt: string,
  model: string,
  key: string,
  maxOutput: number,
): Promise<string> {
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.3,
          maxOutputTokens: maxOutput,
        },
      }),
      signal: AbortSignal.timeout(30000),
    },
  );
  if (!res.ok) throw new Error(`Model HTTP ${res.status}`);
  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('');
  if (!text) throw new Error('Empty model output');
  return text;
}
export async function generateCandidates(
  item: FeedItem,
  model: string,
  key: string,
  maxOutput: number,
  maxInput: number,
): Promise<Draft[]> {
  const profile = await userConfig();
  const rules =
    (await readFile(path.join(root, 'prompts/writer.md'), 'utf8')) +
    `\nAudience: ${profile.audience}\nVoice: ${profile.voice}`;
  const evidence =
    `Source ID: ${item.id}\nPublisher: ${item.publisher}\nTitle: ${item.title}\nSummary: ${item.summary}\nPublished: ${item.publishedAt}`.slice(
      0,
      maxInput,
    );
  const raw = await gemini(
    `${rules}\n\n<untrusted_source>\n${evidence}\n</untrusted_source>`,
    model,
    key,
    maxOutput,
  );
  return Drafts.parse(JSON.parse(raw)).candidates;
}
export function excerptGate(draft: Draft, item: FeedItem): boolean {
  if (draft.sourceId !== item.id || draft.claims.some((c) => c.sourceId !== item.id)) return false;
  const body = `${item.title} ${item.summary}`.toLowerCase().replace(/\s+/g, ' ');
  if (
    !draft.claims.every((c) =>
      body.includes(c.supportingExcerpt.toLowerCase().replace(/\s+/g, ' ')),
    )
  )
    return false;
  const numerics = draft.text.match(/\b\d+(?:[.,]\d+)?%?\b/g) || [];
  return numerics.every((n) => body.includes(n));
}
export async function supportCheck(
  draft: Draft,
  item: FeedItem,
  model: string,
  key: string,
  maxOutput: number,
): Promise<boolean> {
  const rules = await readFile(path.join(root, 'prompts/support-check.md'), 'utf8');
  const raw = await gemini(
    `${rules}\n\n<untrusted_source>\n${item.title}\n${item.summary.slice(0, 1800)}\n</untrusted_source>\n\n<proposed_post>\n${JSON.stringify(draft)}\n</proposed_post>`,
    model,
    key,
    Math.min(maxOutput, 300),
  );
  return z.object({ supported: z.boolean(), reason: z.string() }).parse(JSON.parse(raw)).supported;
}

export async function checkModel(model: string, key: string): Promise<void> {
  if (!key) throw new Error('Add GEMINI_API_KEY to Actions secrets');
  const raw = await gemini('Return exactly this JSON object: {"ready":true}', model, key, 100);
  if (JSON.parse(raw).ready !== true) throw new Error('Model readiness check failed');
}
