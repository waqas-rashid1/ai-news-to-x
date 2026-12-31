import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { describe, it, expect } from 'vitest';
import { parseSchedule } from '../src/config.js';
describe('workflow permissions', () => {
  const ciText = readFileSync('.github/workflows/ci.yml', 'utf8'),
    botText = readFileSync('.github/workflows/bot.yml', 'utf8');
  const ci = parse(ciText),
    bot = parse(botText);
  it('keeps contribution CI secret-free and read-only', () => {
    expect(ci.permissions).toEqual({ contents: 'read' });
    expect(ciText).not.toContain('secrets.');
    expect(ciText).not.toContain('pull_request_target');
  });
  it('restricts publishing to trusted branch events and serializes state writes', () => {
    expect(bot.permissions).toEqual({ contents: 'read' });
    expect(bot.jobs.manage.permissions).toEqual({ contents: 'write' });
    expect(bot.jobs.manage.if).toContain('repository.default_branch');
    expect(bot.on.pull_request).toBeUndefined();
    expect(bot.concurrency['cancel-in-progress']).toBe(false);
    expect(parseSchedule(bot)).toEqual({
      timezone: 'Etc/UTC',
      hour: 8,
      minute: 17,
      hours: [8, 20],
    });
    expect(Number(bot.env.POST_EVERY_DAYS)).toBe(1);
  });
  it('pins Actions and passes inputs via environment rather than shell interpolation', () => {
    for (const workflow of [ci, bot])
      for (const job of Object.values(workflow.jobs) as any[])
        for (const step of job.steps) {
          if (step.uses) expect(step.uses).toMatch(/@[a-f0-9]{40}$/);
          if (step.run) expect(step.run).not.toContain('${{');
        }
  });
});
