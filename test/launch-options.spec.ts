import { test, expect } from '../dist/playwright';
import { capture, expectColour } from './helpers';

test.use({ launchOptions: { args: ['--js-flags=--expose-gc'] }, fakeMedia: { pattern: { color: '#c03020' }, width: 160 } });

test('launch options set with test.use keep their own args and gain the fake media flags', async ({ page }) => {
  const s = await capture(page);
  expectColour(s.centre, [192, 48, 32]);
  expect(await page.evaluate(() => typeof (globalThis as { gc?: unknown }).gc)).toBe('function');
});
