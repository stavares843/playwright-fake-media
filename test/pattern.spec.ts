import { test, expect } from '../dist/playwright';
import { capture, expectColour, expectTone } from './helpers';

test.use({ fakeMedia: { pattern: { color: '#c03020', tone: 440 }, width: 320, height: 240 } });

test('the camera shows the pattern colour and the microphone plays the tone', async ({ page, fakeMediaFiles }) => {
  expect(fakeMediaFiles?.source).toBe('pattern');
  const s = await capture(page);
  expect([s.width, s.height]).toEqual([320, 240]);
  expectColour(s.centre, [192, 48, 32]);
  expectTone(s, 440);
});

test('frames keep arriving', async ({ page }) => {
  const first = await capture(page);
  await page.waitForTimeout(600);
  const later = await page.evaluate(() => window.sample().frames);
  expect(later - first.frames).toBeGreaterThan(3);
});

test('the devices are listed with labels, so no permission prompt was needed', async ({ page }) => {
  await capture(page);
  const kinds = await page.evaluate(async () => {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter((d) => d.label).map((d) => d.kind);
  });
  expect(kinds).toContain('videoinput');
  expect(kinds).toContain('audioinput');
});

test('every context in one browser gets the same clip', async ({ page, browser, baseURL }) => {
  const other = await browser.newContext({ baseURL });
  try {
    const a = await capture(page);
    const b = await capture(await other.newPage());
    expectColour(a.centre, [192, 48, 32]);
    expectColour(b.centre, [192, 48, 32]);
  } finally {
    await other.close();
  }
});
