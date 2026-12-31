import {
  binding,
  userConfig,
  sourcesConfig,
  evergreenConfig,
  limits,
  assertTrustedRun,
  assertManualRun,
} from './config.js';
import { localDate, due, slotId } from './schedule.js';
import { validatePost } from './validate.js';
import { collectFeeds, rank } from './sources.js';
import { generateCandidates, excerptGate, supportCheck } from './generate.js';
import { BufferPublisher, DefinitiveRejection, type ProviderPost } from './buffer.js';
import {
  GitHubStateStore,
  assertBinding,
  addPending,
  recordSkip,
  updateRecord,
  type BotState,
  type SlotRecord,
  type StateSnapshot,
} from './state.js';
import { summary } from './log.js';
export type Selection = {
  text: string;
  sourceId: string | null;
  sourceUrl: string | null;
  evergreenId: string | null;
  kind: 'news' | 'evergreen';
};
export class ContentUnavailable extends Error {}
export async function selectContent(state: BotState | null): Promise<Selection> {
  const cfg = await userConfig();
  if (cfg.contentPolicy !== 'evergreen_only') {
    const key = process.env.GEMINI_API_KEY;
    if (key) {
      const sources = await sourcesConfig();
      const feeds = await collectFeeds(
        sources,
        limits.maxFeeds,
        limits.maxFeedBytes,
        limits.feedTimeoutMs,
      );
      const lastUrl = state?.records
        .slice()
        .reverse()
        .find((r) => r.sourceUrl)?.sourceUrl;
      const lastPublisher = sources.find(
        (s) => lastUrl && new URL(lastUrl).hostname === s.host,
      )?.id;
      for (const item of rank(feeds.items, state?.usedSourceUrls || [], lastPublisher).slice(
        0,
        3,
      )) {
        try {
          const candidates = await generateCandidates(
            item,
            cfg.geminiModel,
            key,
            limits.modelMaxOutputTokens,
            limits.modelMaxInputChars,
          );
          for (const draft of candidates) {
            if (!excerptGate(draft, item)) continue;
            const text = `${draft.text.trim()} ${item.url}`;
            try {
              validatePost(text, state || undefined, item.url);
            } catch {
              continue;
            }
            if (await supportCheck(draft, item, cfg.geminiModel, key, limits.modelMaxOutputTokens))
              return {
                text,
                sourceId: item.id,
                sourceUrl: item.url,
                evergreenId: null,
                kind: 'news',
              };
          }
          await summary(`No supported draft for ${item.url}.`);
        } catch (error) {
          // Do not log model-generated JSON or provider response bodies.
          const message =
            error instanceof Error && /^Model HTTP \d+$/.test(error.message)
              ? error.message
              : 'model response failed validation or timed out';
          await summary(`News drafting unavailable: ${message}.`);
          if (message.startsWith('Model HTTP')) break;
        }
      }
      if (feeds.errors.length)
        await summary(`Feeds unavailable: ${feeds.errors.length} of ${sources.length}.`);
    } else await summary('GEMINI_API_KEY is missing.');
  }
  if (cfg.contentPolicy !== 'news_only') {
    for (const post of await evergreenConfig()) {
      if (state?.usedEvergreenIds.includes(post.id)) continue;
      try {
        validatePost(post.text, state || undefined);
        return {
          text: post.text,
          sourceId: null,
          sourceUrl: null,
          evergreenId: post.id,
          kind: 'evergreen',
        };
      } catch {
        continue;
      }
    }
  }
  throw new ContentUnavailable(
    'No eligible, supported content. Check feeds/model quota or add original evergreen posts if your policy permits them.',
  );
}
export function publisherFor(state: BotState): BufferPublisher {
  return new BufferPublisher(
    process.env.BUFFER_API_KEY || '',
    state.organizationId,
    state.channelId,
    state.handle,
    limits.maxBufferCalls,
  );
}
function classified(post: ProviderPost, handle: string): Partial<SlotRecord> {
  let validLink = false;
  try {
    const u = new URL(post.externalLink || '');
    validLink =
      u.protocol === 'https:' &&
      ['x.com', 'twitter.com', 'www.x.com', 'www.twitter.com'].includes(u.hostname) &&
      new RegExp(`^/${handle}/status/\\d+/?$`, 'i').test(u.pathname) &&
      !u.username &&
      !u.password;
  } catch {}
  if (post.status === 'sent' && validLink)
    return {
      status: 'published',
      bufferPostId: post.id,
      publishedAt: post.sentAt || new Date().toISOString(),
      xPostUrl: post.externalLink,
      failureCode: null,
    };
  if (post.status === 'error')
    return { status: 'rejected', bufferPostId: post.id, failureCode: 'provider_error' };
  return { status: 'accepted', bufferPostId: post.id, failureCode: null };
}
export async function reconcile(
  store: GitHubStateStore,
  publisher: BufferPublisher,
  snapshot: StateSnapshot,
): Promise<StateSnapshot> {
  let current = snapshot;
  for (const record of current.state.records.filter((r) =>
    ['submission_pending', 'unknown', 'accepted'].includes(r.status),
  )) {
    let found: ProviderPost | null = null;
    try {
      found = record.bufferPostId
        ? await publisher.getStatus(record.bufferPostId)
        : await publisher.findExistingSubmission(record);
      if (found && found.text !== record.text) throw new Error('Provider text mismatch');
    } catch {
      await summary(
        `Reconciliation inconclusive for ${record.slotId}; no new post will be submitted.`,
      );
      continue;
    }
    const patch = found
      ? classified(found, current.state.handle)
      : { status: 'unknown' as const, failureCode: 'outcome_unknown' };
    if (record.status !== patch.status || record.bufferPostId !== patch.bufferPostId)
      current = await store.save(updateRecord(current.state, record.slotId, patch), current.sha);
    if (patch.status === 'rejected')
      throw new Error(
        'Buffer reported a failed post; inspect the channel. The slot remains consumed.',
      );
  }
  return current;
}
export async function runPublish(now = new Date(), test = false): Promise<void> {
  if (test) assertManualRun();
  else assertTrustedRun();
  const bound = await binding();
  if (
    test &&
    (process.env.BOT_COMMAND !== 'test-post' ||
      process.env.CONFIRM_HANDLE?.replace(/^@/, '').toLowerCase() !== bound.handle)
  )
    throw new Error('Test posting requires the test-post workflow and an exact confirm_handle.');
  const store = new GitHubStateStore(bound.repository);
  let snap = await store.loadOptional();
  if (!snap) {
    await summary('Not configured; no post submitted. Run setup.');
    return;
  }
  assertBinding(snap.state, bound);
  if (!snap.state.enabled) {
    await summary('Paused; no post submitted.');
    return;
  }
  if (!snap.state.startDate) throw new Error('Activate with a future start date first.');
  const date = localDate(now, bound.schedule.timezone);
  const hasPending = snap.state.records.some((r) =>
    ['submission_pending', 'unknown', 'accepted'].includes(r.status),
  );
  const isDue = test || due(snap.state.startDate, now, bound.schedule, bound.cadenceDays);
  if (!isDue && !hasPending) {
    await summary(`No posting slot on ${date}.`);
    return;
  }
  const publisher = publisherFor(snap.state);
  await publisher.verifyTarget();
  snap = await reconcile(store, publisher, snap);
  if (!isDue) {
    if (
      snap.state.records.some((r) =>
        ['submission_pending', 'unknown', 'accepted'].includes(r.status),
      )
    )
      throw new Error('Previous submission unresolved. Run reconcile; no new post submitted.');
    await summary(`Reconciled previous submission; no posting slot on ${date}.`);
    return;
  }
  const id = slotId(bound.handle, date, test, bound.schedule, now);
  if (snap.state.records.some((r) => r.slotId === id)) {
    await summary(`${id} already recorded; no duplicate submission.`);
    return;
  }
  if (
    snap.state.records.some((r) => ['submission_pending', 'unknown', 'accepted'].includes(r.status))
  )
    throw new Error(
      'Previous submission unresolved. Run reconcile; do not delete state or retry publishing.',
    );
  let choice: Selection;
  try {
    choice = await selectContent(snap.state);
  } catch (error) {
    if (error instanceof ContentUnavailable) {
      if (!test)
        await store.save(recordSkip(snap.state, id, date, 'content_unavailable'), snap.sha);
    }
    throw error;
  }
  if (test && choice.kind !== 'news')
    throw new Error('The live test requires a verified news article; nothing submitted.');
  const length = validatePost(choice.text, snap.state, choice.sourceUrl || undefined);
  snap = await store.save(
    addPending(snap.state, {
      slotId: id,
      localDate: date,
      sourceId: choice.sourceId,
      sourceUrl: choice.sourceUrl,
      evergreenId: choice.evergreenId,
      text: choice.text,
    }),
    snap.sha,
  );
  await summary(`Reserved ${id}: ${choice.kind}, ${length} weighted characters.\n\n${choice.text}`);
  try {
    const result = await publisher.submit(choice.text);
    snap = await store.save(
      updateRecord(snap.state, id, { status: 'accepted', bufferPostId: result.id }),
      snap.sha,
    );
    const post = await publisher.getStatus(result.id);
    if (post.text !== choice.text) throw new Error('Provider text mismatch');
    const patch = classified(post, bound.handle);
    if (patch.status !== 'accepted')
      snap = await store.save(updateRecord(snap.state, id, patch), snap.sha);
    if (patch.status === 'rejected')
      throw new DefinitiveRejection(
        'Buffer reported a failed post; inspect the connected channel.',
      );
    await summary(`Buffer status: ${patch.status}${patch.xPostUrl ? ` — ${patch.xPostUrl}` : ''}.`);
  } catch (error) {
    if (error instanceof DefinitiveRejection) {
      await store.save(
        updateRecord(snap.state, id, { status: 'rejected', failureCode: 'provider_rejected' }),
        snap.sha,
      );
      throw error;
    }
    try {
      await store.save(
        updateRecord(snap.state, id, { status: 'unknown', failureCode: 'submission_uncertain' }),
        snap.sha,
      );
    } catch {}
    throw new Error(`Outcome uncertain for ${id}; do not resubmit. Run reconcile.`);
  }
}
