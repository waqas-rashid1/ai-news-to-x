import { expect, it } from 'vitest';
import { summaryHtml } from '../src/log.js';
it('renders untrusted source and draft text literally in summaries', () => {
  const out = summaryHtml('<img src=x> & [link](https://example.com)');
  expect(out).toBe('<pre>&lt;img src=x&gt; &amp; [link](https://example.com)</pre>\n');
  expect(out).not.toContain('<img');
});
