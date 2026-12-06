import type { Browser } from '@playwright/test';
import { test, expect } from '../dist/playwright';
import { CLIPS, HAS_FFMPEG } from './clips';
import { capture, expectColour, expectTone } from './helpers';

test('each user browser gets its own generated clip', async ({ launchFakeMediaUser }) => {
  const alice = await launchFakeMediaUser({ pattern: { color: '#e01010', tone: 300 }, width: 160 });
  const bob = await launchFakeMediaUser({ pattern: { color: '#1010e0', tone: 600 }, width: 160 });
  const [a, b] = await Promise.all([capture(alice.page), capture(bob.page)]);
  expectColour(a.centre, [224, 16, 16]);
  expectTone(a, 300);
  expectColour(b.centre, [16, 16, 224]);
  expectTone(b, 600);
});

test('each user browser gets its own video file', async ({ launchFakeMediaUser }) => {
  test.skip(!HAS_FFMPEG, 'ffmpeg is not installed');
  const alice = await launchFakeMediaUser({ file: CLIPS.orange.file });
  const bob = await launchFakeMediaUser({ file: CLIPS.purple.file });
  const [a, b] = await Promise.all([capture(alice.page), capture(bob.page)]);
  expectColour(a.centre, CLIPS.orange.rgb);
  expectTone(a, 880);
  expectColour(b.centre, CLIPS.purple.rgb);
  expectTone(b, 330);
});

test('a user browser sits beside the worker page and gets the same context options', async ({ page, launchFakeMediaUser }) => {
  const guest = await launchFakeMediaUser({ pattern: { color: '#10e010' }, width: 160 });
  const [host, visitor] = await Promise.all([capture(page), capture(guest.page)]);
  expectColour(host.centre, [32, 96, 192]);
  expectColour(visitor.centre, [16, 224, 16]);
  expect(await guest.page.evaluate(() => navigator.userAgent)).toBe(await page.evaluate(() => navigator.userAgent));
  expect(guest.page.url()).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/$/);
});

test.describe('after a test', () => {
  test.describe.configure({ mode: 'serial' });
  let launched: Browser | undefined;

  test('launches a user browser', async ({ launchFakeMediaUser }) => {
    launched = (await launchFakeMediaUser({ width: 160 })).browser;
    expect(launched.isConnected()).toBe(true);
  });

  test('the user browser is closed', () => {
    expect(launched?.isConnected()).toBe(false);
  });
});
