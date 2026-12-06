import { test, expect } from '@playwright/test';
import { chromiumArgs, firefoxPrefs, withFakeMedia, fakeMediaLaunchOptions, type PreparedMedia } from '../dist/index';

const media: PreparedMedia = { video: '/cache/a.y4m', audio: '/cache/a.wav', source: 'file', cached: true };

test('chromiumArgs points the fake devices at the prepared files', () => {
  expect(chromiumArgs(media)).toEqual([
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
    '--use-file-for-fake-video-capture=/cache/a.y4m',
    '--use-file-for-fake-audio-capture=/cache/a.wav',
  ]);
  expect(chromiumArgs({ ...media, audio: null })).not.toContainEqual(expect.stringContaining('fake-audio-capture'));
  expect(chromiumArgs()).toEqual(['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream']);
});

test('withFakeMedia keeps other args and replaces earlier fake media flags', () => {
  const base = { headless: false, args: ['--mute-audio', '--use-file-for-fake-video-capture=/old.y4m'] };
  const out = withFakeMedia('chromium', media, base);
  expect(out.headless).toBe(false);
  expect(out.args).toEqual(['--mute-audio', ...chromiumArgs(media)]);
  expect(base.args).toHaveLength(2);
  expect(withFakeMedia('chromium', media, out).args).toEqual(out.args);
});

test('withFakeMedia sets the Firefox prefs and leaves WebKit alone', () => {
  const ff = withFakeMedia('firefox', null, { firefoxUserPrefs: { 'browser.tabs.warnOnClose': false } });
  expect(ff.firefoxUserPrefs).toEqual({ 'browser.tabs.warnOnClose': false, ...firefoxPrefs() });
  expect(firefoxPrefs()).toEqual({ 'media.navigator.streams.fake': true, 'media.navigator.permission.disabled': true });
  const wk = { args: ['--x'] };
  expect(withFakeMedia('webkit', media, wk)).toEqual(wk);
});

test('fakeMediaLaunchOptions prepares the media and returns ready launch options', async () => {
  const out = await fakeMediaLaunchOptions('chromium', { cacheDir: test.info().outputPath('cache'), width: 64, duration: 1 }, { args: ['--x'] });
  expect(out.args![0]).toBe('--x');
  const video = out.args!.find((a) => a.startsWith('--use-file-for-fake-video-capture='))!.split('=')[1];
  expect(video.endsWith('.y4m')).toBe(true);
  expect((await fakeMediaLaunchOptions('firefox', {})).firefoxUserPrefs).toEqual(firefoxPrefs());
});
