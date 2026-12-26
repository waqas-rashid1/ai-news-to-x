import { appendFile } from 'node:fs/promises';
export async function summary(message: string): Promise<void> {
  const safe = message.replace(/\|/g, '\\|');
  console.log(safe);
  if (process.env.GITHUB_STEP_SUMMARY)
    await appendFile(process.env.GITHUB_STEP_SUMMARY, `${safe}\n`);
}
