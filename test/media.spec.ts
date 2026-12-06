import fs = require('node:fs');
import path = require('node:path');
import { test, expect } from '@playwright/test';
import { prepareMedia, rgbToYuvForTest, readY4m, readWav } from './media-helpers';
import { CLIPS, HAS_FFMPEG } from './clips';

const MISSING_FFMPEG = path.join(__dirname, 'no-such-ffmpeg');
const PARTIAL_FFMPEG = path.join(__dirname, 'partial-ffmpeg.sh');

function cacheDir(): string {
  return test.info().outputPath('cache');
}

function captureWarnings(): { messages: string[]; stop(): void } {
  const messages: string[] = [];
  const onWarning = (w: Error) => messages.push(w.message);
  process.on('warning', onWarning);
  return { messages, stop: () => process.off('warning', onWarning) };
}

test.describe('generated pattern', () => {
  test('writes a Y4M of the requested size, rate and colour', async () => {
    const media = await prepareMedia({ cacheDir: cacheDir(), width: 64, height: 48, fps: 10, duration: 1, pattern: { color: '#c03020' } });
    expect(media.source).toBe('pattern');
    expect(media.cached).toBe(false);
    const y4m = readY4m(media.video);
    expect(y4m.header).toBe('YUV4MPEG2 W64 H48 F10:1 Ip A1:1 C420jpeg');
    expect(y4m.frames).toHaveLength(10);
    const [y, u, v] = rgbToYuvForTest([192, 48, 32]);
    expect(y4m.lumaAt(0, 32, 20)).toBe(y);
    expect(y4m.chromaAt(0, 16, 10)).toEqual([u, v]);
  });

  test('the white square moves, so successive frames differ', async () => {
    const media = await prepareMedia({ cacheDir: cacheDir(), width: 64, height: 48, fps: 10, duration: 1 });
    const { frames } = readY4m(media.video);
    expect(frames[0].equals(frames[9])).toBe(false);
    expect(frames[0].equals(frames[1])).toBe(false);
  });

  test('writes a mono 16-bit WAV of the tone', async () => {
    const media = await prepareMedia({ cacheDir: cacheDir(), duration: 1, pattern: { tone: 440 } });
    const wav = readWav(media.audio!);
    expect(wav).toMatchObject({ channels: 1, sampleRate: 48000, bits: 16 });
    expect(wav.samples.length).toBe(48000);
    expect(wav.zeroCrossings).toBeGreaterThanOrEqual(878);
    expect(wav.zeroCrossings).toBeLessThanOrEqual(882);
    expect(wav.peak).toBeGreaterThan(16000);
  });

  test('tone 0 writes silence and audio: false writes no WAV', async () => {
    const silent = await prepareMedia({ cacheDir: cacheDir(), duration: 1, pattern: { tone: 0 } });
    expect(readWav(silent.audio!).peak).toBe(0);
    const mute = await prepareMedia({ cacheDir: cacheDir(), duration: 1, audio: false });
    expect(mute.audio).toBeNull();
  });

  test('is generated once and then served from the cache', async () => {
    const options = { cacheDir: cacheDir(), width: 64, height: 48, duration: 1 };
    const first = await prepareMedia(options);
    const mtime = fs.statSync(first.video).mtimeMs;
    const second = await prepareMedia(options);
    expect(second).toEqual({ ...first, cached: true });
    expect(fs.statSync(second.video).mtimeMs).toBe(mtime);
    const red = await prepareMedia({ ...options, pattern: { color: '#ff0000' } });
    expect(red.video).not.toBe(first.video);
    expect(red.cached).toBe(false);
  });

  test('defaults to 640x480 at 15 fps for 2 seconds', async () => {
    const media = await prepareMedia({ cacheDir: cacheDir(), audio: false });
    const y4m = readY4m(media.video);
    expect(y4m.header).toContain('W640 H480 F15:1');
    expect(y4m.frames).toHaveLength(30);
  });
});

test.describe('fallback', () => {
  test('a file without ffmpeg falls back to the pattern with a warning', async () => {
    const warnings = captureWarnings();
    try {
      const media = await prepareMedia({ cacheDir: cacheDir(), file: __filename, ffmpegPath: MISSING_FFMPEG, duration: 1 });
      expect(media.source).toBe('pattern');
      expect(media.fallbackReason).toContain('ffmpeg not found');
      expect(readY4m(media.video).header).toContain('W640 H480');
      await new Promise((r) => setImmediate(r));
      expect(warnings.messages.join('\n')).toContain('using the generated test pattern instead');
    } finally {
      warnings.stop();
    }
  });

  test('requireFfmpeg turns the fallback into an error', async () => {
    await expect(
      prepareMedia({ cacheDir: cacheDir(), file: __filename, ffmpegPath: MISSING_FFMPEG, requireFfmpeg: true }),
    ).rejects.toThrow('ffmpeg not found');
  });

  test('a missing file is an error, not a fallback', async () => {
    await expect(prepareMedia({ cacheDir: cacheDir(), file: path.join(__dirname, 'nope.mp4') })).rejects.toThrow('no such file');
  });

  test('ffmpeg failing after writing part of a file leaves nothing in the cache', async () => {
    const ffmpegPath = test.info().outputPath('ffmpeg');
    fs.writeFileSync(ffmpegPath, fs.readFileSync(PARTIAL_FFMPEG), { mode: 0o755 });
    await expect(
      prepareMedia({ cacheDir: cacheDir(), file: __filename, ffmpegPath, audio: false }),
    ).rejects.toThrow('ffmpeg exited with 1');
    expect(fs.readdirSync(cacheDir())).toEqual([]);
  });

  test('bad options are rejected', async () => {
    await expect(prepareMedia({ cacheDir: cacheDir(), fps: 29.97 })).rejects.toThrow('fps');
    await expect(prepareMedia({ cacheDir: cacheDir(), width: 321 })).rejects.toThrow('even');
    await expect(prepareMedia({ cacheDir: cacheDir(), duration: 0 })).rejects.toThrow('duration');
    await expect(prepareMedia({ cacheDir: cacheDir(), pattern: { color: 'red' } })).rejects.toThrow('#rrggbb');
  });
});

test.describe('file conversion', () => {
  test.skip(!HAS_FFMPEG, 'ffmpeg is not installed');

  test('converts to Y4M and WAV at the requested rate, keeping the source size and length', async () => {
    const media = await prepareMedia({ cacheDir: cacheDir(), file: CLIPS.orange.file });
    expect(media).toMatchObject({ source: 'file', cached: false });
    const y4m = readY4m(media.video);
    expect(y4m.header).toMatch(/^YUV4MPEG2 W320 H240 F15:1 /);
    expect(y4m.frames).toHaveLength(45);
    const [y] = rgbToYuvForTest(CLIPS.orange.rgb);
    expect(Math.abs(y4m.lumaAt(10, 160, 120) - y)).toBeLessThanOrEqual(3);
    const wav = readWav(media.audio!);
    expect(wav).toMatchObject({ channels: 1, sampleRate: 48000, bits: 16 });
    expect(Math.abs(wav.samples.length - 3 * 48000)).toBeLessThan(2048);
    expect(Math.abs(wav.zeroCrossings / 3 - 2 * 880)).toBeLessThan(20);
  });

  test('duration, width and fps shape the output', async () => {
    const media = await prepareMedia({ cacheDir: cacheDir(), file: CLIPS.orange.file, duration: 1, width: 160, fps: 5 });
    const y4m = readY4m(media.video);
    expect(y4m.header).toMatch(/^YUV4MPEG2 W160 H120 F5:1 /);
    expect(y4m.frames).toHaveLength(5);
  });

  test('never upscales a small source', async () => {
    const media = await prepareMedia({ cacheDir: cacheDir(), file: CLIPS.orange.file, duration: 1, width: 1280, audio: false });
    expect(readY4m(media.video).header).toMatch(/^YUV4MPEG2 W320 H240 /);
  });

  test('never upscales when both width and height are set, and keeps their aspect', async () => {
    const options = { cacheDir: cacheDir(), file: CLIPS.orange.file, duration: 1, audio: false };
    const same = await prepareMedia({ ...options, width: 640, height: 480 });
    expect(readY4m(same.video).header).toMatch(/^YUV4MPEG2 W320 H240 /);
    const wide = await prepareMedia({ ...options, width: 1280, height: 720 });
    expect(readY4m(wide.video).header).toMatch(/^YUV4MPEG2 W320 H180 /);
    const smaller = await prepareMedia({ ...options, width: 160, height: 160 });
    expect(readY4m(smaller.video).header).toMatch(/^YUV4MPEG2 W160 H160 /);
  });

  test('the cache is keyed by content, so a copy hits it and needs no ffmpeg', async () => {
    const dir = cacheDir();
    const first = await prepareMedia({ cacheDir: dir, file: CLIPS.orange.file, duration: 1 });
    const copy = test.info().outputPath('renamed.mp4');
    fs.copyFileSync(CLIPS.orange.file, copy);
    const again = await prepareMedia({ cacheDir: dir, file: copy, duration: 1, ffmpegPath: MISSING_FFMPEG });
    expect(again).toEqual({ ...first, cached: true });
  });

  test('different content or options get different entries', async () => {
    const dir = cacheDir();
    const orange = await prepareMedia({ cacheDir: dir, file: CLIPS.orange.file, duration: 1 });
    const purple = await prepareMedia({ cacheDir: dir, file: CLIPS.purple.file, duration: 1 });
    const shorter = await prepareMedia({ cacheDir: dir, file: CLIPS.orange.file, duration: 2 });
    expect(new Set([orange.video, purple.video, shorter.video]).size).toBe(3);
    expect(fs.readdirSync(dir).filter((f) => f.endsWith('.tmp'))).toEqual([]);
  });

  test('a clip without an audio track gets a silent WAV', async () => {
    const media = await prepareMedia({ cacheDir: cacheDir(), file: CLIPS.green.file, duration: 1 });
    const wav = readWav(media.audio!);
    expect(wav.samples.length).toBe(48000);
    expect(wav.peak).toBe(0);
  });

  test('a file ffmpeg cannot read is an error that quotes ffmpeg', async () => {
    const bogus = test.info().outputPath('bogus.mp4');
    fs.writeFileSync(bogus, 'not a video');
    await expect(prepareMedia({ cacheDir: cacheDir(), file: bogus })).rejects.toThrow(/ffmpeg exited with \d+: .+/);
    expect(fs.readdirSync(cacheDir())).toEqual([]);
  });
});
