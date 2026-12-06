// Runs only in the firefox project, which exists when Playwright's Firefox is installed.
import { test, expect } from '../dist/playwright';
import { capture } from './helpers';

test('Firefox streams its own generated camera and a microphone track without a prompt', async ({
  page,
  fakeMediaFiles,
}) => {
  expect(fakeMediaFiles).toBeNull();
  const s = await capture(page);
  expect(s.width).toBeGreaterThan(0);
  const tracks = (await page.evaluate(() => window.started)) as { audio: string[] };
  expect(tracks.audio).toHaveLength(1);
});
