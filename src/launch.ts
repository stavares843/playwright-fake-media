import { prepareMedia, type FakeMediaOptions, type PreparedMedia } from './media';

/** The subset of Playwright's LaunchOptions this package reads and writes. */
export interface LaunchOptionsLike {
  args?: string[];
  firefoxUserPrefs?: Record<string, string | number | boolean>;
}

const CHROMIUM_FLAGS = [
  '--use-fake-device-for-media-stream',
  '--use-fake-ui-for-media-stream',
  '--use-file-for-fake-video-capture',
  '--use-file-for-fake-audio-capture',
];

function isFakeMediaFlag(arg: string): boolean {
  return CHROMIUM_FLAGS.some((flag) => arg === flag || arg.startsWith(`${flag}=`));
}

/** Chromium command-line flags that feed the camera and microphone from the prepared files. */
export function chromiumArgs(media?: PreparedMedia | null): string[] {
  const args = ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'];
  if (media) {
    args.push(`--use-file-for-fake-video-capture=${media.video}`);
    if (media.audio) args.push(`--use-file-for-fake-audio-capture=${media.audio}`);
  }
  return args;
}

/** Firefox prefs for its built-in fake camera and microphone, with the permission prompt off. */
export function firefoxPrefs(): Record<string, boolean> {
  return {
    'media.navigator.streams.fake': true,
    'media.navigator.permission.disabled': true,
  };
}

let warnedFirefox = false;

function warnFirefoxFile(): void {
  if (warnedFirefox) return;
  warnedFirefox = true;
  process.emitWarning(
    'Firefox cannot read a camera or microphone from a file; it shows its own generated stream instead',
    'PlaywrightFakeMediaWarning',
  );
}

/** A copy of `base` with Chromium flags or Firefox prefs added; other browsers get it unchanged. */
export function withFakeMedia<T extends LaunchOptionsLike>(
  browserName: string,
  media?: PreparedMedia | null,
  base?: T,
): T {
  const options = { ...(base ?? {}) } as T;
  if (browserName === 'chromium') {
    options.args = [...(options.args ?? []).filter((a) => !isFakeMediaFlag(a)), ...chromiumArgs(media)];
  } else if (browserName === 'firefox') {
    if (media?.source === 'file') warnFirefoxFile();
    options.firefoxUserPrefs = { ...(options.firefoxUserPrefs ?? {}), ...firefoxPrefs() };
  }
  return options;
}

/** Prepares the media and returns launch options for `browserName` in one call. */
export async function fakeMediaLaunchOptions<T extends LaunchOptionsLike>(
  browserName: string,
  options?: FakeMediaOptions,
  base?: T,
): Promise<T> {
  if (browserName === 'firefox' && options?.file) warnFirefoxFile();
  const media = browserName === 'chromium' ? await prepareMedia(options) : null;
  return withFakeMedia(browserName, media, base);
}
