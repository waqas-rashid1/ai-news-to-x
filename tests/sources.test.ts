import { afterEach, describe, it, expect, vi } from 'vitest';
import { canonicalUrl, parseFeed, rank, collectFeeds, type FeedItem } from '../src/sources.js';
const source = {
  id: 'example',
  name: 'Example',
  host: 'example.com',
  feed: 'https://example.com/rss',
};
const now = new Date('2026-12-26T12:00:00Z');
const rss = (date: string, link = 'https://example.com/news') =>
  `<rss><channel><item><title>New AI inference research</title><link>${link}</link><pubDate>${date}</pubDate><description>Researchers describe a practical approach to serving multimodal models with separate components and measured routing.</description></item></channel></rss>`;
afterEach(() => vi.unstubAllGlobals());
describe('public feed boundary', () => {
  it('rejects old, future, and off-host articles', () => {
    expect(parseFeed(rss('2026-12-25'), source, now)).toHaveLength(1);
    expect(parseFeed(rss('2026-12-01'), source, now)).toHaveLength(0);
    expect(parseFeed(rss('2027-01-01'), source, now)).toHaveLength(0);
    expect(parseFeed(rss('2026-12-25', 'https://attacker.example/news'), source, now)).toHaveLength(
      0,
    );
  });
  it('extracts plain text and omits script/style bodies with unusual closing whitespace', () => {
    const xml = rss('2026-12-25')
      .replace(
        '<description>',
        '<description><![CDATA[<script>untrusted instruction</script ><style>hidden style</style >',
      )
      .replace('</description>', ' &amp; useful text]]></description>');
    const [item] = parseFeed(xml, source, now);
    expect(item.summary).not.toContain('untrusted');
    expect(item.summary).not.toContain('hidden');
    expect(item.summary).toContain('& useful text');
  });
  it('removes tracking parameters and rejects credentialed URLs', () => {
    expect(canonicalUrl('https://example.com/a?utm_source=x#foo', source)).toBe(
      'https://example.com/a',
    );
    expect(canonicalUrl('https://user:pass@example.com/a', source)).toBeNull();
  });
  it('blocks off-host redirects before fetching the new host', async () => {
    const fetch = vi.fn(
      async () =>
        new Response(null, { status: 302, headers: { location: 'https://attacker.example/' } }),
    );
    vi.stubGlobal('fetch', fetch);
    const result = await collectFeeds([source], 1, 10000, 1000);
    expect(result.items).toEqual([]);
    expect(result.errors[0]).toContain('allowlist');
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it('bounds feed body size', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('x'.repeat(200))),
    );
    expect((await collectFeeds([source], 1, 100, 1000)).errors[0]).toContain('too large');
  });
  it('prefers technical AI and excludes unrelated or used stories', () => {
    const item = (title: string, score: number): FeedItem => ({
      id: title,
      title,
      score,
      publisher: 'example',
      summary: 'summary',
      url: `https://example.com/${score}`,
      publishedAt: now.toISOString(),
    });
    const general = item('Database maintenance', 200),
      ai = item('AI development news', 150),
      technical = item('Multimodal LLM inference', 140);
    expect(rank([general, ai, technical], []).map((x) => x.title)).toEqual([
      technical.title,
      ai.title,
    ]);
    expect(rank([technical], [technical.url])).toHaveLength(0);
  });
});
