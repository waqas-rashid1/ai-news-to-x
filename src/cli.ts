import {
  binding,
  userConfig,
  repository,
  targetHandle,
  assertTrustedRun,
  assertManualRun,
  fingerprint,
} from './config.js';
import { addDays, localDate, dayNumber, nextDates, scheduleTimes } from './schedule.js';
import { selectContent, publisherFor, runPublish, reconcile } from './pipeline.js';
import { GitHubStateStore, initialState, assertBinding, updateRecord } from './state.js';
import { discoverTarget } from './buffer.js';
import { checkModel } from './generate.js';
import { validatePost } from './validate.js';
import { summary } from './log.js';

async function verifyModel() {
  const cfg = await userConfig();
  if (cfg.contentPolicy !== 'evergreen_only')
    await checkModel(cfg.geminiModel, process.env.GEMINI_API_KEY || '');
}
function confirm(handle: string) {
  if ((process.env.CONFIRM_HANDLE || '').replace(/^@/, '').toLowerCase() !== handle)
    throw new Error('Enter your exact X handle in confirm_handle.');
}
export async function main(
  command = process.env.BOT_COMMAND || process.argv[2] || 'preview',
): Promise<void> {
  if (command === 'fixtures') {
    const text =
      'Before choosing an AI model, define the task and keep a small set of real failure cases. A repeatable evaluation is more useful than a single impressive answer.';
    await summary(`Offline example (${validatePost(text)} characters): ${text}`);
    return;
  }
  if (command === 'publish' || command === 'test-post') {
    await runPublish(new Date(), command === 'test-post');
    return;
  }
  if (command === 'preview') {
    const selected = await selectContent(null);
    await summary(`Preview only: ${selected.kind}\n\n${selected.text}`);
    return;
  }
  if (command === 'connections') {
    await discoverTarget(process.env.BUFFER_API_KEY || '', targetHandle());
    await verifyModel();
    await summary(
      `Verified Buffer target @${targetHandle()} and configured model access. No post submitted.`,
    );
    return;
  }
  assertTrustedRun();
  const store = new GitHubStateStore(repository());
  if (command === 'status') {
    const snap = await store.loadOptional();
    if (!snap) {
      await summary('Not configured. Add secrets and TARGET_X_HANDLE, then run setup.');
      return;
    }
    const state = snap.state,
      bound = await binding();
    const confirmed = state.records.filter((r) => r.status === 'published');
    await summary(
      `@${state.handle}: ${state.enabled ? 'active' : 'paused'}; ${confirmed.length} confirmed posts (${confirmed.filter((r) => r.sourceUrl).length} news, ${confirmed.filter((r) => r.evergreenId).length} evergreen). Last attempt: ${state.records.at(-1)?.attemptedAt || 'none'}. Last confirmed: ${confirmed.at(-1)?.xPostUrl || 'none'}.`,
    );
    await summary(
      `Unresolved submissions: ${state.records.filter((r) => ['submission_pending', 'unknown', 'accepted'].includes(r.status)).length}.`,
    );
    assertBinding(state, bound);
    if (state.startDate)
      await summary(
        `Eligible dates: ${nextDates(state.startDate, new Date(), bound.schedule, bound.cadenceDays).join(', ')}. Time: ${scheduleTimes(bound.schedule)} ${bound.schedule.timezone}. Dates already consumed are never replayed.`,
      );
    return;
  }
  if (command === 'pause') {
    assertManualRun();
    const snap = await store.load();
    snap.state.enabled = false;
    await store.save(snap.state, snap.sha);
    await summary('Paused. New posts are stopped; inspect Buffer for any already accepted post.');
    return;
  }
  const bound = await binding();
  if (command === 'setup') {
    assertManualRun();
    const existing = await store.loadOptional();
    if (existing) assertBinding(existing.state, bound);
    const target = await discoverTarget(process.env.BUFFER_API_KEY || '', bound.handle);
    if (
      existing &&
      (existing.state.channelId !== target.channelId ||
        existing.state.organizationId !== target.organizationId)
    )
      throw new Error('Buffer target differs from initialized state. No state changed.');
    await verifyModel();
    const draft = await selectContent(existing?.state || null);
    await summary(`Verified @${bound.handle}. Preview only (${draft.kind}):\n\n${draft.text}`);
    if (!existing) await store.create(initialState(bound, target));
    await summary(
      existing
        ? 'Existing setup verified. Activation state and history preserved.'
        : 'Setup complete; PAUSED. Review the target and draft, then run activate with confirm_handle.',
    );
    return;
  }
  let snap = await store.load();
  if (command === 'reschedule') {
    assertManualRun();
    confirm(bound.handle);
    if (snap.state.enabled) throw new Error('Run pause before reschedule.');
    if (snap.state.repository !== bound.repository || snap.state.handle !== bound.handle)
      throw new Error('Reschedule cannot change repository or account.');
    if (
      snap.state.records.some((r) =>
        ['submission_pending', 'unknown', 'accepted'].includes(r.status),
      )
    )
      throw new Error('Resolve pending submissions using the previous settings before reschedule.');
    await publisherFor(snap.state).verifyTarget();
    const today = localDate(new Date(), bound.schedule.timezone);
    const start = process.env.START_DATE || addDays(today, 1);
    if (dayNumber(start) <= dayNumber(today))
      throw new Error('start_date must be a future local date');
    snap.state.bindingHash = fingerprint(bound);
    snap.state.startDate = start;
    await store.save(snap.state, snap.sha);
    await summary(
      `Schedule updated: ${scheduleTimes(bound.schedule)} ${bound.schedule.timezone}, every ${bound.cadenceDays} days, starting ${start}. History preserved; still PAUSED. Run activate to resume.`,
    );
    return;
  }
  assertBinding(snap.state, bound);
  if (command === 'activate') {
    assertManualRun();
    confirm(bound.handle);
    await publisherFor(snap.state).verifyTarget();
    await verifyModel();
    if (!snap.state.startDate) {
      const today = localDate(new Date(), bound.schedule.timezone);
      const start = process.env.START_DATE || addDays(today, 1);
      if (dayNumber(start) <= dayNumber(today))
        throw new Error('start_date must be a future local date');
      snap.state.startDate = start;
    } else if (process.env.START_DATE && process.env.START_DATE !== snap.state.startDate)
      throw new Error('Resume preserves the original anchor; leave start_date blank.');
    snap.state.enabled = true;
    await store.save(snap.state, snap.sha);
    await summary(
      `Activated @${bound.handle}. Anchor: ${snap.state.startDate}. Schedule: ${scheduleTimes(bound.schedule)} ${bound.schedule.timezone}, every ${bound.cadenceDays} days. No post submitted by activation.`,
    );
    return;
  }
  if (command === 'reconcile') {
    const publisher = publisherFor(snap.state);
    await publisher.verifyTarget();
    snap = await reconcile(store, publisher, snap);
    const pending = snap.state.records.filter((r) =>
      ['submission_pending', 'unknown', 'accepted'].includes(r.status),
    );
    if (pending.length)
      throw new Error(
        `${pending.length} unresolved submission(s); inspect Buffer and docs/operations.md.`,
      );
    await summary('Reconciliation complete. No unresolved submissions.');
    return;
  }
  if (command === 'recover') {
    assertManualRun();
    confirm(bound.handle);
    const record = snap.state.records.find((r) => r.slotId === process.env.RECOVERY_SLOT);
    if (
      !record ||
      record.textHash !== process.env.CONFIRM_TEXT_HASH ||
      !['unknown', 'accepted', 'submission_pending'].includes(record.status)
    )
      throw new Error('Recovery slot, text hash, or status does not match.');
    const id = process.env.RECOVERY_BUFFER_ID;
    const skip = process.env.RECOVERY_SKIP === 'true';
    if (Boolean(id) === skip)
      throw new Error('Provide exactly one verified Buffer post ID or recovery_skip=true.');
    if (skip) {
      await store.save(
        updateRecord(snap.state, record.slotId, { status: 'skipped', failureCode: 'manual_skip' }),
        snap.sha,
      );
      await summary('Slot permanently skipped; no new post submitted.');
      return;
    }
    const publisher = publisherFor(snap.state);
    await publisher.verifyTarget();
    const post = await publisher.getStatus(id!);
    if (post.text !== record.text) throw new Error('Recovery post text does not match');
    snap = await store.save(
      updateRecord(snap.state, record.slotId, { bufferPostId: id!, status: 'accepted' }),
      snap.sha,
    );
    await reconcile(store, publisher, snap);
    await summary('Verified recovery recorded. Run status to inspect the outcome.');
    return;
  }
  throw new Error('Unknown command');
}
