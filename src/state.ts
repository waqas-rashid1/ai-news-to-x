import { fingerprint, type Schedule } from './config.js';
import { z } from 'zod';
import { textHash } from './validate.js';

export const SlotSchema = z.object({
  slotId: z.string(),
  localDate: z.string(),
  sourceId: z.string().nullable(),
  sourceUrl: z.string().nullable(),
  evergreenId: z.string().nullable(),
  text: z.string(),
  textHash: z.string(),
  status: z.enum(['submission_pending', 'accepted', 'published', 'rejected', 'unknown', 'skipped']),
  attemptedAt: z.string().nullable(),
  bufferPostId: z.string().nullable(),
  publishedAt: z.string().nullable(),
  xPostUrl: z.string().nullable(),
  failureCode: z.string().nullable(),
});
export type SlotRecord = z.infer<typeof SlotSchema>;
export const StateSchema = z.object({
  schemaVersion: z.literal(2),
  repository: z.string(),
  handle: z.string(),
  organizationId: z.string(),
  channelId: z.string(),
  bindingHash: z.string(),
  enabled: z.boolean(),
  startDate: z.string(),
  records: z.array(SlotSchema),
  usedHashes: z.array(z.string()),
  usedSourceUrls: z.array(z.string()),
  usedEvergreenIds: z.array(z.string()),
});
export type BotState = z.infer<typeof StateSchema>;
export type StateSnapshot = { state: BotState; sha: string };
export type Binding = {
  repository: string;
  handle: string;
  schedule: Schedule;
  cadenceDays: number;
};
export function initialState(
  bound: Binding,
  target: { organizationId: string; channelId: string },
): BotState {
  return {
    schemaVersion: 2,
    repository: bound.repository,
    handle: bound.handle,
    ...target,
    bindingHash: fingerprint(bound),
    enabled: false,
    startDate: '',
    records: [],
    usedHashes: [],
    usedSourceUrls: [],
    usedEvergreenIds: [],
  };
}
export function assertBinding(state: BotState, bound: Binding): void {
  if (
    state.bindingHash !== fingerprint(bound) ||
    state.repository !== bound.repository ||
    state.handle !== bound.handle
  )
    throw new Error(
      'Account or schedule changed after setup. Pause, restore the original settings, or create a new deployment; never delete live state.',
    );
}
export function addPending(
  state: BotState,
  record: Omit<
    SlotRecord,
    | 'status'
    | 'textHash'
    | 'attemptedAt'
    | 'bufferPostId'
    | 'publishedAt'
    | 'xPostUrl'
    | 'failureCode'
  >,
): BotState {
  if (state.records.some((x) => x.slotId === record.slotId))
    throw new Error('Slot already recorded');
  if (state.records.some((x) => ['submission_pending', 'unknown', 'accepted'].includes(x.status)))
    throw new Error('Prior submission unresolved');
  const next = structuredClone(state);
  next.records.push({
    ...record,
    textHash: textHash(record.text),
    status: 'submission_pending',
    attemptedAt: new Date().toISOString(),
    bufferPostId: null,
    publishedAt: null,
    xPostUrl: null,
    failureCode: null,
  });
  next.usedHashes.push(textHash(record.text));
  if (record.sourceUrl) next.usedSourceUrls.push(record.sourceUrl);
  if (record.evergreenId) next.usedEvergreenIds.push(record.evergreenId);
  return next;
}
export function recordSkip(state: BotState, slot: string, date: string, reason: string): BotState {
  if (state.records.some((x) => x.slotId === slot)) throw new Error('Slot already recorded');
  const next = structuredClone(state);
  next.records.push({
    slotId: slot,
    localDate: date,
    sourceId: null,
    sourceUrl: null,
    evergreenId: null,
    text: '',
    textHash: '',
    status: 'skipped',
    attemptedAt: null,
    bufferPostId: null,
    publishedAt: null,
    xPostUrl: null,
    failureCode: reason,
  });
  return StateSchema.parse(next);
}
export function updateRecord(state: BotState, id: string, patch: Partial<SlotRecord>): BotState {
  const next = structuredClone(state);
  const rec = next.records.find((r) => r.slotId === id);
  if (!rec) throw new Error('Slot missing');
  Object.assign(rec, patch);
  StateSchema.parse(next);
  return next;
}
export class GitHubStateStore {
  constructor(
    private repo: string,
    private branch = 'bot-state',
    private token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '',
  ) {
    if (!/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(repo)) throw new Error('Invalid repository');
    if (branch !== 'bot-state') throw new Error('State branch must be bot-state');
    if (!token) throw new Error('GitHub token missing; run this command through Actions');
  }
  private async request(method: string, path: string, body?: object): Promise<Response> {
    return fetch(`https://api.github.com/repos/${this.repo}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${this.token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'Content-Type': 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15000),
    });
  }
  async loadOptional(): Promise<StateSnapshot | null> {
    const res = await this.request('GET', `/contents/state.json?ref=${this.branch}`);
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`State load HTTP ${res.status}; publishing blocked`);
    const data = (await res.json()) as { content: string; sha: string };
    if (!data.content || !data.sha) throw new Error('State response incomplete');
    return {
      state: StateSchema.parse(
        JSON.parse(Buffer.from(data.content.replace(/\s/g, ''), 'base64').toString('utf8')),
      ),
      sha: data.sha,
    };
  }
  async load(): Promise<StateSnapshot> {
    const state = await this.loadOptional();
    if (!state) throw new Error('No initialized state. Run setup first.');
    return state;
  }
  async create(state: BotState): Promise<StateSnapshot> {
    StateSchema.parse(state);
    const treeRes = await this.request('POST', '/git/trees', {
      tree: [
        {
          path: 'state.json',
          mode: '100644',
          type: 'blob',
          content: JSON.stringify(state, null, 2) + '\n',
        },
      ],
    });
    if (!treeRes.ok) throw new Error(`Create state tree HTTP ${treeRes.status}`);
    const tree = (await treeRes.json()) as { sha: string };
    const commitRes = await this.request('POST', '/git/commits', {
      message: 'Initialize independent bot state (paused)',
      tree: tree.sha,
      parents: [],
    });
    if (!commitRes.ok) throw new Error(`Create state commit HTTP ${commitRes.status}`);
    const commit = (await commitRes.json()) as { sha: string };
    const ref = await this.request('POST', '/git/refs', {
      ref: `refs/heads/${this.branch}`,
      sha: commit.sha,
    });
    if (!ref.ok)
      throw new Error(
        `State branch creation HTTP ${ref.status}; existing state will not be overwritten`,
      );
    return this.load();
  }
  async save(state: BotState, sha: string): Promise<StateSnapshot> {
    StateSchema.parse(state);
    const res = await this.request('PUT', '/contents/state.json', {
      message: 'Update bot posting state',
      content: Buffer.from(JSON.stringify(state, null, 2) + '\n').toString('base64'),
      sha,
      branch: this.branch,
    });
    if (res.status === 409 || res.status === 422)
      throw new Error('State conflict; no publishing retry');
    if (!res.ok) throw new Error(`State save HTTP ${res.status}`);
    const data = (await res.json()) as { content?: { sha?: string } };
    if (!data.content?.sha) throw new Error('State save response incomplete');
    return { state, sha: data.content.sha };
  }
}
