import fs = require('node:fs');
import os = require('node:os');
import path = require('node:path');
import crypto = require('node:crypto');
import { spawn, spawnSync } from 'node:child_process';
import { parseColor, writePatternY4m, writeToneWav, type Rgb } from './generate';

/** Bumped whenever the converted output changes, so old cache entries are not reused. */
const FORMAT_VERSION = 1;

export interface PatternOptions {
  /** Background colour of the generated clip, `#rrggbb` or `[r, g, b]`. Default `#2060c0`. */
  color?: string | Rgb;
  /** Tone of the generated audio in Hz; 0 for silence. Default 440. */
  tone?: number;
}

export interface FakeMediaOptions {
  /** A video file ffmpeg can read. Leave out to use the generated pattern. */
  file?: string;
  /** Output width in pixels. Default 640, never upscaled for a file. */
  width?: number;
  /** Output height in pixels. Default: from the width and the source's aspect ratio. Never upscaled for a file. */
  height?: number;
  /** Output frame rate. Default 15. */
  fps?: number;
  /** Seconds of the file to keep; the browser loops it. Default 10 for a file, 2 for the pattern. */
  duration?: number;
  /** Feed the microphone too. Default true. */
  audio?: boolean;
  /** The generated clip used when there is no file or no ffmpeg. */
  pattern?: PatternOptions;
  /** Where converted files are kept. Default `$PLAYWRIGHT_FAKE_MEDIA_CACHE`, else `node_modules/.cache/playwright-fake-media`. */
  cacheDir?: string;
  /** The ffmpeg binary. Default `$FFMPEG_PATH`, else `ffmpeg` on the PATH. */
  ffmpegPath?: string;
  /** Throw instead of falling back to the pattern when a file is given and ffmpeg is missing. */
  requireFfmpeg?: boolean;
}

export interface PreparedMedia {
  /** Absolute path of the Y4M video. */
  video: string;
  /** Absolute path of the WAV audio, or null when `audio: false`. */
  audio: string | null;
  /** Where the frames come from. */
  source: 'file' | 'pattern';
  /** True when nothing had to be converted or generated. */
  cached: boolean;
  /** Why a given file was replaced by the pattern. */
  fallbackReason?: string;
}

const ffmpegChecks = new Map<string, boolean>();

/** True when the ffmpeg binary runs. */
export function hasFfmpeg(ffmpegPath = defaultFfmpeg()): boolean {
  let ok = ffmpegChecks.get(ffmpegPath);
  if (ok === undefined) {
    const res = spawnSync(ffmpegPath, ['-hide_banner', '-version'], { stdio: 'ignore' });
    ok = !res.error && res.status === 0;
    ffmpegChecks.set(ffmpegPath, ok);
  }
  return ok;
}

export function defaultCacheDir(): string {
  if (process.env.PLAYWRIGHT_FAKE_MEDIA_CACHE) return path.resolve(process.env.PLAYWRIGHT_FAKE_MEDIA_CACHE);
  const modules = path.resolve('node_modules');
  if (fs.existsSync(modules)) return path.join(modules, '.cache', 'playwright-fake-media');
  return path.join(os.tmpdir(), 'playwright-fake-media');
}

function defaultFfmpeg(): string {
  return process.env.FFMPEG_PATH || 'ffmpeg';
}

/** SHA-256 of a file's bytes, as hex. */
export function hashFile(file: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    fs.createReadStream(file)
      .on('error', reject)
      .on('data', (chunk) => hash.update(chunk))
      .on('end', () => resolve(hash.digest('hex')));
  });
}

function keyOf(parts: object): string {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify({ v: FORMAT_VERSION, ...parts }))
    .digest('hex')
    .slice(0, 32);
}

function positive(name: string, value: number | undefined, fallback: number): number {
  if (value === undefined) return fallback;
  if (!(value > 0) || !Number.isFinite(value)) throw new RangeError(`playwright-fake-media: ${name} must be a positive number`);
  return value;
}

function frameRate(value: number | undefined): number {
  if (value === undefined) return 15;
  if (!Number.isInteger(value) || value < 1 || value > 120) {
    throw new RangeError(`playwright-fake-media: fps must be an integer from 1 to 120, got ${value}`);
  }
  return value;
}

function even(name: string, value: number | undefined): number | undefined {
  if (value === undefined) return undefined;
  if (!Number.isInteger(value) || value < 2 || value % 2) {
    throw new RangeError(`playwright-fake-media: ${name} must be an even integer, got ${value}`);
  }
  return value;
}

type Writer = (tmp: string) => Promise<void> | void;

interface Entry {
  video: string;
  audio: string | null;
}

function entryFor(cacheDir: string, key: string, options: FakeMediaOptions): Entry {
  return {
    video: path.join(cacheDir, `${key}.y4m`),
    audio: options.audio === false ? null : path.join(cacheDir, `${key}.wav`),
  };
}

function isMissing(file: string | null): file is string {
  return file !== null && !fs.existsSync(file);
}

// Parallel workers may produce the same entry; the rename keeps readers from seeing a half-written file.
async function produce(target: string, write: Writer): Promise<void> {
  const tmp = `${target}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  try {
    await write(tmp);
    fs.renameSync(tmp, target);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

/** Writes the entry's missing files; true when none were missing. */
async function fill(entry: Entry, writeVideo: Writer, writeAudio: Writer): Promise<boolean> {
  let cached = true;
  for (const [target, write] of [[entry.video, writeVideo], [entry.audio, writeAudio]] as const) {
    if (!isMissing(target)) continue;
    cached = false;
    await produce(target, write);
  }
  return cached;
}

function runFfmpeg(ffmpegPath: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpegPath, ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', ...args], {
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let stderr = '';
    child.stderr.on('data', (d) => (stderr += d));
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new FfmpegError(`ffmpeg exited with ${code}: ${stderr.trim()}`, stderr));
    });
  });
}

class FfmpegError extends Error {
  constructor(message: string, readonly stderr: string) {
    super(message);
  }
}

function scaleFilter(width: number | undefined, height: number | undefined): string {
  if (width && height) {
    // Shrinks the requested box until it fits inside the source.
    const w = `min(min(${width},iw),ih*${width}/${height})`;
    const h = `min(min(${height},ih),iw*${height}/${width})`;
    return `scale='trunc(${w}/2)*2':'trunc(${h}/2)*2'`;
  }
  if (height) return `scale=-2:'min(${height},ih)'`;
  const w = width ?? 640;
  return `scale='min(${w},iw)':-2`;
}

async function preparePattern(options: FakeMediaOptions, cacheDir: string, fallbackReason?: string): Promise<PreparedMedia> {
  const color = parseColor(options.pattern?.color ?? '#2060c0');
  const tone = options.pattern?.tone ?? 440;
  if (!(tone >= 0) || !Number.isFinite(tone)) throw new RangeError('playwright-fake-media: pattern.tone must be 0 or more');
  const width = even('width', options.width) ?? 640;
  const height = even('height', options.height) ?? Math.floor((width * 3) / 8) * 2;
  const fps = frameRate(options.fps);
  const seconds = positive('duration', options.duration, 2);
  const key = keyOf({ kind: 'pattern', color, tone, width, height, fps, seconds });
  const entry = entryFor(cacheDir, key, options);
  const cached = await fill(
    entry,
    (tmp) => writePatternY4m(tmp, { width, height, fps, seconds, color }),
    (tmp) => writeToneWav(tmp, { seconds, frequency: tone }),
  );
  return { ...entry, source: 'pattern', cached, ...(fallbackReason ? { fallbackReason } : {}) };
}

/** Converts the file to cached Y4M and WAV, or generates the pattern when there is no file or no ffmpeg. */
export async function prepareMedia(options: FakeMediaOptions = {}): Promise<PreparedMedia> {
  const cacheDir = path.resolve(options.cacheDir ?? defaultCacheDir());
  fs.mkdirSync(cacheDir, { recursive: true });
  if (!options.file) return preparePattern(options, cacheDir);

  const file = path.resolve(options.file);
  if (!fs.statSync(file, { throwIfNoEntry: false })?.isFile()) {
    throw new Error(`playwright-fake-media: no such file ${file}`);
  }
  const width = even('width', options.width);
  const height = even('height', options.height);
  const fps = frameRate(options.fps);
  const seconds = positive('duration', options.duration, 10);
  const key = keyOf({ kind: 'file', hash: await hashFile(file), width, height, fps, seconds });
  const entry = entryFor(cacheDir, key, options);
  if (!isMissing(entry.video) && !isMissing(entry.audio)) return { ...entry, source: 'file', cached: true };

  const ffmpegPath = options.ffmpegPath ?? defaultFfmpeg();
  if (!hasFfmpeg(ffmpegPath)) {
    const reason = `ffmpeg not found (${ffmpegPath}), so ${path.basename(file)} cannot be converted`;
    if (options.requireFfmpeg) throw new Error(`playwright-fake-media: ${reason}`);
    process.emitWarning(`${reason}; using the generated test pattern instead`, 'PlaywrightFakeMediaWarning');
    return preparePattern(options, cacheDir, reason);
  }

  const cached = await fill(
    entry,
    (tmp) =>
      runFfmpeg(ffmpegPath, [
        '-i', file, '-t', String(seconds), '-an',
        '-vf', `fps=${fps},${scaleFilter(width, height)}`,
        '-pix_fmt', 'yuv420p', '-f', 'yuv4mpegpipe', tmp,
      ]),
    async (tmp) => {
      try {
        await runFfmpeg(ffmpegPath, [
          '-i', file, '-t', String(seconds), '-vn', '-map', '0:a:0?',
          '-ac', '1', '-ar', '48000', '-c:a', 'pcm_s16le', '-f', 'wav', tmp,
        ]);
      } catch (err) {
        if (!(err instanceof FfmpegError) || !/does not contain any stream/i.test(err.stderr)) throw err;
        writeToneWav(tmp, { seconds, frequency: 0 });
      }
    },
  );
  return { ...entry, source: 'file', cached };
}
