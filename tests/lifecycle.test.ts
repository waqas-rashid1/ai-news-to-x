import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest';
import { main } from '../src/cli.js';
import { runPublish } from '../src/pipeline.js';
import { checkModel } from '../src/generate.js';
import type { BotState } from '../src/state.js';
vi.mock('../src/generate.js', () => ({
  checkModel: vi.fn(async () => {}),
  generateCandidates: vi.fn(async (item: any) => [
    {
      text: 'Separate tokenizer and vision encoding stages can help route multimodal inference workloads more efficiently. This design gives developers another option when serving open models.',
      sourceId: item.id,
      topic: 'AI',
      claims: [
        {
          claim: 'Separate stages',
          sourceId: item.id,
          supportingExcerpt: 'Separate tokenizer and vision encoding stages',
        },
      ],
    },
  ]),
  excerptGate: vi.fn(() => true),
  supportCheck: vi.fn(async () => true),
}));
let state: BotState | null = null,
  treeState: BotState | null = null,
  sha = 0,
  submits = 0,
  throwAfterSubmit = false,
  conflict = false,
  channelCount = 1,
  handle = 'alice_ai',
  repo = 'alice/news',
  post: any = null;
function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status });
}
function configure(h: string, r: string) {
  handle = h;
  repo = r;
  for (const [key, value] of Object.entries({
    GITHUB_ACTIONS: 'true',
    GITHUB_EVENT_NAME: 'workflow_dispatch',
    GITHUB_REF: 'refs/heads/main',
    DEFAULT_BRANCH: 'main',
    GITHUB_REPOSITORY: r,
    TARGET_X_HANDLE: h,
    GITHUB_TOKEN: 'fixture-token',
    BUFFER_API_KEY: 'fixture-buffer',
    GEMINI_API_KEY: 'fixture-model',
    CONFIRM_HANDLE: h,
    BOT_COMMAND: 'setup',
  }))
    vi.stubEnv(key, value);
}
beforeEach(() => {
  state = null;
  treeState = null;
  sha = 0;
  submits = 0;
  throwAfterSubmit = false;
  conflict = false;
  channelCount = 1;
  post = null;
  vi.mocked(checkModel).mockReset();
  vi.mocked(checkModel).mockResolvedValue();
  configure('alice_ai', 'alice/news');
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.stubGlobal(
    'fetch',
    vi.fn(async (raw: RequestInfo | URL, init?: RequestInit) => {
      const url = String(raw),
        body = init?.body ? JSON.parse(String(init.body)) : {};
      if (url.startsWith('https://api.github.com/')) {
        expect(url).toContain(`/repos/${repo}/`);
        if (url.includes('/contents/state.json')) {
          if (init?.method === 'PUT') {
            if (conflict || body.sha !== `sha-${sha}`) return json({}, 409);
            state = JSON.parse(Buffer.from(body.content, 'base64').toString());
            sha++;
            return json({ content: { sha: `sha-${sha}` } });
          }
          return state
            ? json({
                content: Buffer.from(JSON.stringify(state)).toString('base64'),
                sha: `sha-${sha}`,
              })
            : json({}, 404);
        }
        if (url.endsWith('/git/trees')) {
          treeState = JSON.parse(body.tree[0].content);
          return json({ sha: 'tree-fixture' });
        }
        if (url.endsWith('/git/commits')) {
          expect(body.parents).toEqual([]);
          return json({ sha: 'commit-fixture' });
        }
        if (url.endsWith('/git/refs')) {
          if (state) return json({}, 422);
          state = treeState;
          sha++;
          return json({ ref: body.ref });
        }
        throw new Error('Unexpected GitHub request');
      }
      if (url === 'https://api.buffer.com') {
        const channel = {
          id: 'channel-fixture',
          organizationId: 'org-fixture',
          name: 'Example',
          service: 'twitter',
          externalLink: `https://x.com/${handle}`,
          isDisconnected: false,
          isLocked: false,
        };
        if (body.query.includes('GetOrganizations'))
          return json({ data: { account: { organizations: [{ id: 'org-fixture' }] } } });
        if (body.query.includes('query Channels'))
          return json({ data: { channels: Array.from({ length: channelCount }, () => channel) } });
        if (body.query.includes('query Verify')) return json({ data: { channel } });
        if (body.query.includes('mutation Create')) {
          submits++;
          post = {
            id: 'post-fixture',
            text: body.variables.input.text,
            status: 'sent',
            externalLink: `https://x.com/${handle}/status/12345`,
            sentAt: new Date().toISOString(),
            createdAt: new Date().toISOString(),
            channelId: 'channel-fixture',
          };
          if (throwAfterSubmit) throw new Error('Lost response');
          return json({ data: { createPost: { __typename: 'PostActionSuccess', post } } });
        }
        if (body.query.includes('query Posts'))
          return json({
            data: {
              posts: {
                edges: post ? [{ node: post }] : [],
                pageInfo: { endCursor: null, hasNextPage: false },
              },
            },
          });
        if (body.query.includes('query Post(')) return json({ data: { post } });
        throw new Error('Unexpected Buffer request');
      }
      if (new URL(url).hostname === 'blog.cloudflare.com')
        return new Response(
          `<rss><channel><item><title>Multimodal LLM inference update</title><link>https://blog.cloudflare.com/example-news/</link><pubDate>${new Date().toUTCString()}</pubDate><description>Separate tokenizer and vision encoding stages improve routing for multimodal workloads and provide a practical approach to open model serving.</description></item></channel></rss>`,
        );
      return new Response('<rss><channel></channel></rss>');
    }),
  );
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
describe('complete deployment lifecycle with simulated providers', () => {
  for (const [h, r] of [
    ['alice_ai', 'alice/news'],
    ['bob_updates', 'bob/another-bot'],
  ])
    it(`isolates ${r} through setup, activation, one test, retry, and pause`, async () => {
      configure(h, r);
      await main('setup');
      expect(state!.enabled).toBe(false);
      expect(submits).toBe(0);
      expect(state!.repository).toBe(r);
      await main('activate');
      const anchor = state!.startDate;
      vi.stubEnv('BOT_COMMAND', 'test-post');
      await runPublish(new Date(), true);
      expect(submits).toBe(1);
      expect(state!.records[0].status).toBe('published');
      expect(state!.records[0].xPostUrl).toContain(`/${h}/status/`);
      await runPublish(new Date(), true);
      expect(submits).toBe(1);
      expect(state!.startDate).toBe(anchor);
      await main('pause');
      expect(state!.enabled).toBe(false);
      await runPublish(new Date(), true);
      expect(submits).toBe(1);
    });
  it('repeated setup preserves existing state and creates no post', async () => {
    await main('setup');
    const before = JSON.stringify(state);
    await main('setup');
    expect(JSON.stringify(state)).toBe(before);
    expect(submits).toBe(0);
  });
  it('rejects ambiguous/missing targets and invalid model without creating state', async () => {
    channelCount = 2;
    await expect(main('setup')).rejects.toThrow('exactly one');
    expect(state).toBeNull();
    channelCount = 0;
    await expect(main('setup')).rejects.toThrow('exactly one');
    channelCount = 1;
    vi.mocked(checkModel).mockRejectedValue(new Error('Model HTTP 403'));
    await expect(main('setup')).rejects.toThrow('403');
    expect(state).toBeNull();
  });
  it('refuses activation without exact handle confirmation', async () => {
    await main('setup');
    vi.stubEnv('CONFIRM_HANDLE', 'someone_else');
    await expect(main('activate')).rejects.toThrow('exact');
    expect(state!.enabled).toBe(false);
  });
  it('does not send when durable reservation conflicts', async () => {
    await main('setup');
    await main('activate');
    conflict = true;
    vi.stubEnv('BOT_COMMAND', 'test-post');
    await expect(runPublish(new Date(), true)).rejects.toThrow('conflict');
    expect(submits).toBe(0);
  });
  it('reconciles a lost submission response without submitting twice', async () => {
    await main('setup');
    await main('activate');
    vi.stubEnv('BOT_COMMAND', 'test-post');
    throwAfterSubmit = true;
    await expect(runPublish(new Date(), true)).rejects.toThrow('uncertain');
    expect(state!.records[0].status).toBe('unknown');
    throwAfterSubmit = false;
    await runPublish(new Date(), true);
    expect(submits).toBe(1);
    expect(state!.records[0].status).toBe('published');
  });
  it('keeps a lost outcome blocked if Buffer cannot find the post', async () => {
    await main('setup');
    await main('activate');
    vi.stubEnv('BOT_COMMAND', 'test-post');
    throwAfterSubmit = true;
    await expect(runPublish(new Date(), true)).rejects.toThrow('uncertain');
    post = null;
    await runPublish(new Date(), true);
    expect(submits).toBe(1);
    expect(state!.records[0].status).toBe('unknown');
  });
  it('reconciles a pending result on a day without a posting slot', async () => {
    await main('setup');
    await main('activate');
    vi.stubEnv('BOT_COMMAND', 'test-post');
    throwAfterSubmit = true;
    await expect(runPublish(new Date(), true)).rejects.toThrow('uncertain');
    throwAfterSubmit = false;
    // Before tomorrow's anchor, there cannot be a regular posting slot.
    await runPublish(new Date(), false);
    expect(submits).toBe(1);
    expect(state!.records[0].status).toBe('published');
  });
  it('reschedules only while paused, preserves history, and requires reactivation', async () => {
    await main('setup');
    await main('activate');
    await expect(main('reschedule')).rejects.toThrow('pause');
    vi.stubEnv('BOT_COMMAND', 'test-post');
    await runPublish(new Date(), true);
    await main('pause');
    const records = JSON.stringify(state!.records),
      sources = JSON.stringify(state!.usedSourceUrls);
    state!.bindingHash = 'old-schedule-fingerprint';
    await main('reschedule');
    expect(state!.enabled).toBe(false);
    expect(state!.bindingHash).not.toBe('old-schedule-fingerprint');
    expect(JSON.stringify(state!.records)).toBe(records);
    expect(JSON.stringify(state!.usedSourceUrls)).toBe(sources);
    await main('activate');
    expect(state!.enabled).toBe(true);
    expect(submits).toBe(1);
  });
  it('refuses reschedule with uncertain submissions or wrong confirmation', async () => {
    await main('setup');
    await main('activate');
    vi.stubEnv('BOT_COMMAND', 'test-post');
    throwAfterSubmit = true;
    await expect(runPublish(new Date(), true)).rejects.toThrow('uncertain');
    await main('pause');
    await expect(main('reschedule')).rejects.toThrow('pending');
    vi.stubEnv('CONFIRM_HANDLE', 'other');
    await expect(main('reschedule')).rejects.toThrow('exact');
    expect(submits).toBe(1);
  });
  it('rejects untrusted branch and fork PR event before writes', async () => {
    vi.stubEnv('GITHUB_REF', 'refs/heads/contributor');
    await expect(main('setup')).rejects.toThrow('default branch');
    expect(state).toBeNull();
    vi.stubEnv('GITHUB_REF', 'refs/heads/main');
    vi.stubEnv('GITHUB_EVENT_NAME', 'pull_request');
    await expect(main('setup')).rejects.toThrow('default branch');
  });
});
