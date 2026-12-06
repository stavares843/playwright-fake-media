import { test, expect } from '../dist/playwright';
import { CLIPS, HAS_FFMPEG } from './clips';
import { capture, expectColour } from './helpers';

test.skip(!HAS_FFMPEG, 'ffmpeg is not installed');
test.use({ fakeMedia: { file: CLIPS.green.file, width: 160 } });

test('a clip without audio gives a silent microphone, and the video is scaled down', async ({ page }) => {
  const s = await capture(page);
  expect([s.width, s.height]).toEqual([160, 120]);
  expectColour(s.centre, CLIPS.green.rgb);
  expect(s.rms).toBeLessThan(0.001);
});
