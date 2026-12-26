import { describe, it, expect } from 'vitest';
import { validatePost, textHash } from '../src/validate.js';
import { excerptGate } from '../src/generate.js';
import { initialState, addPending, assertBinding } from '../src/state.js';
const bound = {
  repository: 'alice/news',
  handle: 'alice_ai',
  schedule: { timezone: 'Etc/UTC', hour: 15, minute: 17 },
  cadenceDays: 2,
};
const target = { organizationId: 'org-fixture', channelId: 'channel-fixture' };
const text =
  'Measure useful AI behavior against real examples before deciding whether a larger model improves the application.';
describe('content and state validation', () => {
  it('checks X weighted URL length, mentions, and maximum length', () => {
    expect(validatePost(`${text} https://example.com/${'long'.repeat(100)}`)).toBe(
      text.length + 24,
    );
    expect(() => validatePost(`${text} @someone`)).toThrow();
    expect(() => validatePost('x'.repeat(281))).toThrow();
  });
  it('rejects duplicate text and source reuse', () => {
    const state = initialState(bound, target);
    state.usedHashes = [textHash(text)];
    expect(() => validatePost(text, state)).toThrow('duplicate');
    state.usedHashes = [];
    state.usedSourceUrls = ['https://example.com/a'];
    expect(() =>
      validatePost(`${text} https://example.com/a`, state, 'https://example.com/a'),
    ).toThrow('Source already used');
  });
  it('requires exact evidence and supported numbers', () => {
    const item = {
      id: 'source',
      publisher: 'example',
      title: 'AI research',
      summary: 'The new model can process images.',
      url: 'https://example.com/a',
      publishedAt: '2026-12-25',
      score: 1,
    };
    const draft = {
      text: 'The new model can process images with a useful design.',
      sourceId: 'source',
      topic: 'AI',
      claims: [
        { claim: 'Processes images', sourceId: 'source', supportingExcerpt: 'can process images' },
      ],
    };
    expect(excerptGate(draft, item)).toBe(true);
    expect(excerptGate({ ...draft, text: 'The new model is 100% better at images.' }, item)).toBe(
      false,
    );
  });
  it('binds independent deployments and rejects drift', () => {
    const state = initialState(bound, target);
    assertBinding(state, bound);
    expect(() => assertBinding(state, { ...bound, repository: 'bob/news' })).toThrow();
    expect(() => assertBinding(state, { ...bound, handle: 'bob_ai' })).toThrow();
    expect(() => assertBinding(state, { ...bound, cadenceDays: 3 })).toThrow();
  });
  it('reserves a slot once and blocks an unresolved predecessor', () => {
    const initial = initialState(bound, target);
    const pending = {
      slotId: 'alice_ai:2026-12-26',
      localDate: '2026-12-26',
      sourceId: null,
      sourceUrl: null,
      evergreenId: null,
      text,
    };
    const state = addPending(initial, pending);
    expect(() => addPending(state, pending)).toThrow('already recorded');
    expect(() => addPending(state, { ...pending, slotId: 'alice_ai:2026-12-28' })).toThrow(
      'unresolved',
    );
    expect(initial.records).toHaveLength(0);
  });
});
