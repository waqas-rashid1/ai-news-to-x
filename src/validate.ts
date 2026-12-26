import { createHash } from 'node:crypto';
import twitterText from 'twitter-text';
import type { BotState } from './state.js';

export function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
export function textHash(text: string): string {
  return createHash('sha256').update(normalizeText(text)).digest('hex');
}
function tokens(text: string): Set<string> {
  return new Set(
    normalizeText(text)
      .split(' ')
      .filter((x) => x.length > 2),
  );
}
export function similarity(a: string, b: string): number {
  const x = tokens(a),
    y = tokens(b),
    u = new Set([...x, ...y]);
  return u.size === 0 ? 0 : [...x].filter((t) => y.has(t)).length / u.size;
}
export function validatePost(text: string, state?: BotState, sourceUrl?: string): number {
  if (text.trim() !== text || /\s{2,}/.test(text)) throw new Error('Post whitespace is malformed');
  if (/@[A-Za-z0-9_]+/.test(text)) throw new Error('Mentions are not allowed');
  if ((text.match(/#/g) || []).length > 1) throw new Error('Too many hashtags');
  if (
    /\b(we built|i built|we tested|i tested|my team|the future is here|game.changer)\b/i.test(text)
  )
    throw new Error('Unsupported or hype language');
  const urls = text.match(/https?:\/\/[^\s]+/g) || [];
  if (urls.length > 1 || (sourceUrl && (urls.length !== 1 || urls[0] !== sourceUrl)))
    throw new Error('Unexpected source URL');
  const parsed = twitterText.parseTweet(text);
  if (!parsed.valid || parsed.weightedLength > 280 || parsed.weightedLength < 40)
    throw new Error(`X weighted length invalid: ${parsed.weightedLength}`);
  if (state) {
    if (state.usedHashes.includes(textHash(text))) throw new Error('Exact duplicate');
    if (sourceUrl && state.usedSourceUrls.includes(sourceUrl))
      throw new Error('Source already used');
    if (state.records.slice(-60).some((r) => similarity(r.text, text) >= 0.7))
      throw new Error('Near duplicate');
  }
  return parsed.weightedLength;
}
