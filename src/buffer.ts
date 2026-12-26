import type { SlotRecord } from './state.js';

export type ProviderPost = {
  id: string;
  text: string;
  status: string;
  externalLink: string | null;
  sentAt: string | null;
  createdAt: string;
  channelId: string;
};
type PostsData = {
  posts?: {
    edges: Array<{ node: ProviderPost }>;
    pageInfo: { endCursor: string | null; hasNextPage: boolean };
  };
};
export class DefinitiveRejection extends Error {}
type GqlResult = { data?: Record<string, unknown>; errors?: Array<{ message?: string }> };
type ChannelInfo = {
  id: string;
  name: string;
  service: string;
  externalLink: string | null;
  isDisconnected: boolean;
  isLocked: boolean;
  organizationId: string;
};
function isTarget(c: ChannelInfo, org: string, channel: string, expectedHandle: string): boolean {
  let linkHandle = '';
  let validHost = false;
  try {
    if (c.externalLink) {
      const url = new URL(c.externalLink);
      validHost =
        !url.username &&
        !url.password &&
        url.pathname.split('/').filter(Boolean).length === 1 &&
        url.protocol === 'https:' &&
        ['x.com', 'twitter.com', 'www.x.com', 'www.twitter.com'].includes(url.hostname);
      linkHandle = url.pathname.split('/').filter(Boolean)[0]?.toLowerCase() || '';
    }
  } catch {}
  return (
    c.id === channel &&
    c.organizationId === org &&
    c.service === 'twitter' &&
    validHost &&
    linkHandle === expectedHandle.toLowerCase() &&
    !c.isDisconnected &&
    !c.isLocked
  );
}
async function queryBuffer<T>(
  key: string,
  query: string,
  variables: Record<string, unknown>,
): Promise<T> {
  const res = await fetch('https://api.buffer.com', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`Buffer HTTP ${res.status}`);
  const json = (await res.json()) as GqlResult;
  if (json.errors?.length)
    throw new Error('Buffer GraphQL error; check API permissions and provider status');
  if (!json.data) throw new Error('Buffer response missing data');
  return json.data as T;
}
export async function discoverTarget(
  key: string,
  expectedHandle: string,
): Promise<{ organizationId: string; channelId: string }> {
  if (!key) throw new Error('Buffer API key missing');
  const account = await queryBuffer<{ account?: { organizations?: Array<{ id: string }> } }>(
    key,
    'query GetOrganizations { account { organizations { id } } }',
    {},
  );
  const organizations = account.account?.organizations;
  if (!organizations?.length || organizations.length > 5)
    throw new Error('Buffer organization list missing or too large');
  const matches: Array<{ organizationId: string; channelId: string }> = [];
  for (const org of organizations) {
    const data = await queryBuffer<{ channels?: ChannelInfo[] }>(
      key,
      'query Channels($input: ChannelsInput!) { channels(input:$input) { id name service externalLink isDisconnected isLocked organizationId } }',
      { input: { organizationId: org.id } },
    );
    if (!Array.isArray(data.channels)) throw new Error('Buffer channels response missing');
    for (const c of data.channels) {
      if (isTarget(c, org.id, c.id, expectedHandle))
        matches.push({ organizationId: org.id, channelId: c.id });
    }
  }
  if (matches.length !== 1) {
    throw new Error(
      `Expected exactly one connected @${expectedHandle} X channel; found ${matches.length}. Check the selected handle and connections in Buffer.`,
    );
  }
  return matches[0];
}
export class BufferPublisher {
  private calls = 0;
  constructor(
    private key: string,
    private org: string,
    private channel: string,
    private expectedHandle: string,
    private maxCalls = 20,
  ) {
    if (!key || !org || !channel) throw new Error('Buffer configuration incomplete');
  }
  private async gql<T>(query: string, variables: Record<string, unknown>): Promise<T> {
    if (++this.calls > this.maxCalls) throw new Error('Buffer call budget exceeded');
    return queryBuffer<T>(this.key, query, variables);
  }
  async verifyTarget(): Promise<void> {
    const data = await this.gql<{ channel?: ChannelInfo }>(
      'query Verify($input: ChannelInput!) { channel(input:$input) { id name service externalLink isDisconnected isLocked organizationId } }',
      { input: { id: this.channel } },
    );
    if (!data.channel || !isTarget(data.channel, this.org, this.channel, this.expectedHandle))
      throw new Error(
        'Buffer channel is missing, disconnected, locked, or does not match TARGET_X_HANDLE',
      );
  }
  async submit(text: string): Promise<ProviderPost> {
    const query =
      'mutation Create($input: CreatePostInput!) { createPost(input:$input) { __typename ... on PostActionSuccess { post { id text status externalLink sentAt createdAt channelId } } ... on MutationError { message } } }';
    const data = await this.gql<{
      createPost?: { __typename: string; message?: string; post?: ProviderPost };
    }>(query, {
      input: {
        text,
        channelId: this.channel,
        assets: [],
        mode: 'shareNow',
        schedulingType: 'automatic',
        needsApproval: false,
        saveToDraft: false,
        aiAssisted: true,
      },
    });
    const out = data.createPost;
    if (!out) throw new Error('Buffer mutation response missing');
    if (out.__typename !== 'PostActionSuccess')
      throw new DefinitiveRejection(
        'Buffer rejected the post; inspect the connected channel in Buffer',
      );
    if (!out.post?.id || out.post.text !== text || out.post.channelId !== this.channel)
      throw new Error('Buffer acceptance incomplete or mismatched');
    return out.post;
  }
  async getStatus(id: string): Promise<ProviderPost> {
    const data = await this.gql<{ post?: ProviderPost }>(
      'query Post($input: PostInput!) { post(input:$input) { id text status externalLink sentAt createdAt channelId } }',
      { input: { id } },
    );
    if (data.post?.id !== id || data.post.channelId !== this.channel)
      throw new Error('Buffer post missing or wrong channel');
    return data.post;
  }
  async findExistingSubmission(record: SlotRecord): Promise<ProviderPost | null> {
    const since = new Date(
      new Date(record.attemptedAt || Date.now()).valueOf() - 3600_000,
    ).toISOString();
    let after: string | null = null;
    let pages = 0;
    let match: ProviderPost | null = null;
    do {
      const data: PostsData = await this.gql<PostsData>(
        'query Posts($input: PostsInput!, $after: String) { posts(input:$input,first:50,after:$after) { edges { node { id text status externalLink sentAt createdAt channelId } } pageInfo { endCursor hasNextPage } } }',
        {
          input: {
            organizationId: this.org,
            filter: { channelIds: [this.channel], createdAt: { start: since } },
          },
          after,
        },
      );
      const result: PostsData['posts'] = data.posts;
      if (!result?.edges || !result.pageInfo) throw new Error('Buffer posts response incomplete');
      const matches = result.edges
        .map((x: { node: ProviderPost }) => x.node)
        .filter((p: ProviderPost) => p.text === record.text && p.channelId === this.channel);
      if (matches.length > 1 || (matches.length === 1 && match))
        throw new Error('Multiple exact Buffer matches; manual recovery required');
      if (matches.length === 1) match = matches[0];
      if (!result.pageInfo.hasNextPage) return match;
      after = result.pageInfo.endCursor;
      if (!after) throw new Error('Buffer pagination cursor missing');
      pages++;
    } while (pages < 5);
    throw new Error('Buffer reconciliation exceeded page limit');
  }
}
