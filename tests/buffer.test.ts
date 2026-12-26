import { afterEach, expect, it, vi } from 'vitest';
import { BufferPublisher, discoverTarget } from '../src/buffer.js';
import type { SlotRecord } from '../src/state.js';
const channel = {
  id: 'test-channel',
  organizationId: 'test-org',
  name: 'Test',
  service: 'twitter',
  externalLink: 'https://x.com/test_ai',
  isLocked: false,
  isDisconnected: false,
};
const publisher = () => new BufferPublisher('fixture', 'test-org', 'test-channel', 'test_ai');
const json = (data: unknown) => new Response(JSON.stringify({ data }));
afterEach(() => {
  vi.unstubAllGlobals();
});
it('rejects lookalike hosts, different handles, and disconnected channels', async () => {
  for (const bad of [
    { externalLink: 'https://x.com.evil.example/test_ai' },
    { externalLink: 'https://x.com/other_ai' },
    { externalLink: 'https://x.com/test_ai/status/123' },
    { isDisconnected: true },
    { organizationId: 'another-org' },
  ]) {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => json({ channel: { ...channel, ...bad } })),
    );
    await expect(publisher().verifyTarget()).rejects.toThrow('does not match');
  }
});
it('discovers only the exact connected handle across organizations', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url, init) => {
      const body = JSON.parse(init.body);
      return json(
        body.query.includes('GetOrganizations')
          ? { account: { organizations: [{ id: 'test-org' }] } }
          : {
              channels: [
                { ...channel, id: 'other', externalLink: 'https://x.com/other_ai' },
                channel,
              ],
            },
      );
    }),
  );
  await expect(discoverTarget('fixture', 'test_ai')).resolves.toEqual({
    organizationId: 'test-org',
    channelId: 'test-channel',
  });
});
it('rejects a provider status response for a different post ID', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => json({ post: { id: 'other', channelId: 'test-channel' } })),
  );
  await expect(publisher().getStatus('expected')).rejects.toThrow('missing or wrong');
});
it('does not accept an ambiguous exact-text match across pagination', async () => {
  let calls = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      calls++;
      return json({
        posts: {
          edges: [
            { node: { id: `post-${calls}`, text: 'original text', channelId: 'test-channel' } },
          ],
          pageInfo: { endCursor: 'cursor', hasNextPage: calls === 1 },
        },
      });
    }),
  );
  await expect(
    publisher().findExistingSubmission({
      text: 'original text',
      attemptedAt: new Date().toISOString(),
    } as SlotRecord),
  ).rejects.toThrow('Multiple exact');
  expect(calls).toBe(2);
});
