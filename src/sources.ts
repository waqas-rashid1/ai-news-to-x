import { createHash } from 'node:crypto';
import { Parser } from 'htmlparser2';
import { XMLParser } from 'fast-xml-parser';
import type { Source } from './config.js';

export type FeedItem = {
  id: string;
  publisher: string;
  title: string;
  summary: string;
  url: string;
  publishedAt: string;
  score: number;
};
const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  textNodeName: '#text',
  processEntities: true,
});
function stripHtml(s: string): string {
  let text = '';
  let suppressed = 0;
  const html = new Parser(
    {
      onopentag(name) {
        if (name === 'script' || name === 'style') suppressed++;
        if (!suppressed) text += ' ';
      },
      ontext(value) {
        if (!suppressed) text += value;
      },
      onclosetag(name) {
        if ((name === 'script' || name === 'style') && suppressed) suppressed--;
        if (!suppressed) text += ' ';
      },
    },
    { decodeEntities: true },
  );
  html.end(s);
  return text.replace(/\s+/g, ' ').trim().slice(0, 1500);
}
function asText(v: unknown): string {
  if (typeof v === 'string' || typeof v === 'number') return String(v);
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return asText(o['#text'] ?? o['@_href'] ?? '');
  }
  return '';
}
function list(v: unknown): unknown[] {
  return v === undefined ? [] : Array.isArray(v) ? v : [v];
}
export function canonicalUrl(raw: string, source: Source): string | null {
  try {
    const u = new URL(raw);
    const hosts = source.id === 'github' ? [source.host, 'blog.github.com'] : [source.host];
    if (u.protocol !== 'https:' || !hosts.includes(u.hostname) || u.username || u.password)
      return null;
    u.hash = '';
    for (const k of [...u.searchParams.keys()])
      if (/^utm_|^(fbclid|gclid|ref)$/i.test(k)) u.searchParams.delete(k);
    return u.toString();
  } catch {
    return null;
  }
}
async function fetchBounded(
  url: string,
  source: Source,
  maxBytes: number,
  timeoutMs: number,
): Promise<string> {
  let current = url;
  for (let redirects = 0; redirects < 4; redirects++) {
    if (!canonicalUrl(current, source)) throw new Error('Feed redirect left allowlist');
    const res = await fetch(current, {
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        'User-Agent': 'AINewsToX/1.0',
        Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml',
      },
    });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) throw new Error('Redirect missing location');
      current = new URL(loc, current).toString();
      continue;
    }
    if (!res.ok) throw new Error(`Feed HTTP ${res.status}`);
    const announced = Number(res.headers.get('content-length') || 0);
    if (announced > maxBytes) throw new Error('Feed too large');
    const reader = res.body?.getReader();
    if (!reader) throw new Error('Feed missing body');
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw new Error('Feed too large');
      }
      chunks.push(part.value);
    }
    return Buffer.concat(chunks).toString('utf8');
  }
  throw new Error('Too many feed redirects');
}
export function parseFeed(xml: string, source: Source, now = new Date()): FeedItem[] {
  const doc = parser.parse(xml) as Record<string, any>;
  const raw = list(doc.rss?.channel?.item ?? doc.feed?.entry);
  const output: FeedItem[] = [];
  for (const value of raw) {
    try {
      const item = value as Record<string, unknown>;
      const title = stripHtml(asText(item.title));
      const summary = stripHtml(asText(item.description ?? item.summary ?? item.content));
      const link = asText(item.link) || asText(item.guid) || asText(item.id);
      const url = canonicalUrl(link, source);
      const date = new Date(asText(item.pubDate ?? item.published ?? item.updated));
      const age = now.valueOf() - date.valueOf();
      if (
        !url ||
        !title ||
        summary.length < 70 ||
        !Number.isFinite(age) ||
        age < -2 * 3600_000 ||
        age > 7 * 86400_000
      )
        continue;
      const words = `${title} ${summary}`.toLowerCase();
      const terms = [
        'ai',
        'model',
        'developer',
        'engineering',
        'infrastructure',
        'database',
        'security',
        'open source',
        'performance',
        'reliability',
        'release',
        'research',
        'agent',
      ];
      const relevance = terms.filter((t) => words.includes(t)).length;
      const score =
        Math.max(0, 168 - Math.round(age / 3600_000)) +
        relevance * 10 +
        Math.min(10, Math.floor(summary.length / 100));
      output.push({
        id: createHash('sha256').update(url).digest('hex').slice(0, 16),
        publisher: source.id,
        title,
        summary,
        url,
        publishedAt: date.toISOString(),
        score,
      });
    } catch {
      continue;
    }
  }
  return output;
}
export async function collectFeeds(
  sources: Source[],
  maxFeeds: number,
  maxBytes: number,
  timeoutMs: number,
): Promise<{ items: FeedItem[]; errors: string[] }> {
  const results = await Promise.all(
    sources.slice(0, maxFeeds).map(async (source) => {
      try {
        return {
          source,
          items: parseFeed(await fetchBounded(source.feed, source, maxBytes, timeoutMs), source),
          error: '',
        };
      } catch (e) {
        return {
          source,
          items: [],
          error: `${source.id}: ${e instanceof Error ? e.message : 'unknown error'}`,
        };
      }
    }),
  );
  return {
    items: results.flatMap((x) => x.items),
    errors: results.filter((x) => x.error).map((x) => x.error),
  };
}
const aiHeadline =
  /\b(?:ai|llms?|agents?|copilot|chatgpt|gpt|gemini|claude|machine learning|neural|inference|multimodal|models?)\b/i;
const technicalHeadline =
  /\b(?:llms?|agents?|copilot|chatgpt|gpt|gemini|claude|inference|multimodal)\b/i;
function rankedScore(item: FeedItem, lastPublisher?: string): number {
  return (
    item.score +
    (technicalHeadline.test(item.title) ? 80 : 30) -
    (item.publisher === lastPublisher ? 20 : 0)
  );
}
export function rank(items: FeedItem[], usedUrls: string[], lastPublisher?: string): FeedItem[] {
  return items
    .filter((x) => !usedUrls.includes(x.url) && aiHeadline.test(x.title))
    .sort(
      (a, b) =>
        rankedScore(b, lastPublisher) - rankedScore(a, lastPublisher) || a.url.localeCompare(b.url),
    );
}
