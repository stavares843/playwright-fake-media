import { test, expect } from '../dist/playwright';
import { CLIPS, HAS_FFMPEG } from './clips';
import { capture, expectColour, expectTone } from './helpers';

test.skip(!HAS_FFMPEG, 'ffmpeg is not installed');
test.use({ fakeMedia: { file: CLIPS.orange.file } });

test('the camera shows the clip and the microphone plays its audio track', async ({ page, fakeMediaFiles }) => {
  expect(fakeMediaFiles?.source).toBe('file');
  const s = await capture(page);
  expect([s.width, s.height]).toEqual([320, 240]);
  expectColour(s.centre, CLIPS.orange.rgb);
  expectTone(s, 880);
});
