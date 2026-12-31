import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { parse } from 'yaml';
import { z } from 'zod';

const sourceRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const root = existsSync(path.join(sourceRoot, 'package.json'))
  ? sourceRoot
  : path.resolve(sourceRoot, '..');
export const UserSchema = z.object({
  contentPolicy: z.enum(['news_only', 'prefer_news', 'evergreen_only']),
  geminiModel: z.string().regex(/^[a-zA-Z0-9._-]+$/),
  audience: z.string().min(3).max(300),
  voice: z.string().min(3).max(500),
});
export const SourceSchema = z.object({
  id: z.string(),
  name: z.string(),
  feed: z.url(),
  host: z.string(),
});
export type Source = z.infer<typeof SourceSchema>;
export const EvergreenSchema = z.object({
  id: z.string(),
  topic: z.string(),
  text: z.string().min(40),
});
export type Evergreen = z.infer<typeof EvergreenSchema>;
export async function jsonFile<T>(relative: string, schema: z.ZodType<T>): Promise<T> {
  return schema.parse(JSON.parse(await readFile(path.join(root, relative), 'utf8')));
}
export const userConfig = () => jsonFile('config/user.json', UserSchema);
export const sourcesConfig = () => jsonFile('config/sources.json', z.array(SourceSchema).max(8));
export const evergreenConfig = () => jsonFile('content/evergreen.json', z.array(EvergreenSchema));
export const limits = {
  maxFeeds: 8,
  maxFeedBytes: 2097152,
  feedTimeoutMs: 15000,
  modelMaxOutputTokens: 1800,
  modelMaxInputChars: 7000,
  maxBufferCalls: 20,
};
export type Schedule = { timezone: string; hour: number; minute: number; hours?: number[] };
export function parseSchedule(document: unknown): Schedule {
  const schema = z.object({
    on: z.object({
      schedule: z
        .array(z.object({ cron: z.string(), timezone: z.string().default('Etc/UTC') }))
        .length(1),
    }),
  });
  const entry = schema.parse(document).on.schedule[0];
  const match = /^(\d{1,2}) (\d{1,2}(?:,\d{1,2})*) \* \* \*$/.exec(entry.cron);
  const hours = match
    ? match[2]
        .split(',')
        .map(Number)
        .sort((a, b) => a - b)
    : [];
  if (
    !match ||
    Number(match[1]) > 59 ||
    hours.some((h) => h > 23) ||
    new Set(hours).size !== hours.length ||
    hours.length > 6
  )
    throw new Error(
      'Use one cron: MINUTE HOURS * * *, with 1–6 unique comma-separated hours (0–23).',
    );
  try {
    new Intl.DateTimeFormat('en', { timeZone: entry.timezone }).format();
  } catch {
    throw new Error('Schedule timezone must be a valid IANA timezone');
  }
  return {
    timezone: entry.timezone,
    hour: hours[0],
    minute: Number(match[1]),
    ...(hours.length > 1 ? { hours } : {}),
  };
}
async function workflowConfig() {
  return parse(await readFile(path.join(root, '.github/workflows/bot.yml'), 'utf8'));
}
export async function scheduleConfig(): Promise<Schedule> {
  return parseSchedule(await workflowConfig());
}
export async function cadenceConfig(): Promise<number> {
  const doc = await workflowConfig();
  return z.coerce.number().int().min(1).max(30).parse(doc.env?.POST_EVERY_DAYS);
}
export function targetHandle(): string {
  const h = (process.env.TARGET_X_HANDLE || '').replace(/^@/, '').toLowerCase();
  if (!/^[a-z0-9_]{1,15}$/.test(h))
    throw new Error('Set the Actions variable TARGET_X_HANDLE to your X handle (without a URL).');
  return h;
}
export function repository(): string {
  const repo = process.env.GITHUB_REPOSITORY || process.env.BOT_REPOSITORY || '';
  if (!/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(repo))
    throw new Error('Repository must be OWNER/REPO');
  return repo;
}
export function defaultBranch(): string {
  return process.env.DEFAULT_BRANCH || 'main';
}
export function assertTrustedRun(): void {
  if (
    process.env.GITHUB_ACTIONS !== 'true' ||
    process.env.GITHUB_REF !== `refs/heads/${defaultBranch()}` ||
    !['workflow_dispatch', 'schedule'].includes(process.env.GITHUB_EVENT_NAME || '')
  )
    throw new Error(
      'This operation requires a manual or scheduled Actions run on the default branch.',
    );
  repository();
}
export function assertManualRun(): void {
  assertTrustedRun();
  if (process.env.GITHUB_EVENT_NAME !== 'workflow_dispatch')
    throw new Error('This operation requires a manual workflow run');
}
export async function binding() {
  const schedule = await scheduleConfig();
  return {
    repository: repository(),
    handle: targetHandle(),
    schedule,
    cadenceDays: await cadenceConfig(),
  };
}
export function fingerprint(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}
