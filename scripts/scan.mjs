// Offline pre-publication guard. GitHub secret scanning complements this, not replaces it.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
const files = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' })
  .split('\0')
  .filter(Boolean);
const patterns = [
  /\bgh[pousr]_[A-Za-z0-9]{25,}\b/,
  /\bgithub_pat_[A-Za-z0-9_]{30,}\b/,
  /\bAIza[A-Za-z0-9_-]{30,}\b/,
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
];
let errors = 0;
for (const file of files) {
  if (/(^|\/)\.env(?:\.|$)/.test(file) && !file.endsWith('.env.example')) {
    console.error(`Forbidden credential file: ${file}`);
    errors++;
  }
  const text = readFileSync(file, 'utf8');
  if (patterns.some((p) => p.test(text))) {
    console.error(`Potential credential in ${file}; value suppressed.`);
    errors++;
  }
  if (file === 'state.json' || file.startsWith('assets/profile/') || file === 'docs/progress.md') {
    console.error(`Private deployment artifact: ${file}`);
    errors++;
  }
}
if (errors) process.exitCode = 1;
else
  console.log(
    `Checked ${files.length} tracked files; no matching credentials or deployment artifacts.`,
  );
