import { appendFile } from 'node:fs/promises';
export function summaryHtml(message: string): string {
  return `<pre>${message.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</pre>\n`;
}
export async function summary(message: string): Promise<void> {
  console.log(message);
  if (process.env.GITHUB_STEP_SUMMARY)
    await appendFile(process.env.GITHUB_STEP_SUMMARY, summaryHtml(message));
}
