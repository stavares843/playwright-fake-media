# playwright-fake-media

[![npm](https://img.shields.io/npm/v/playwright-fake-media)](https://www.npmjs.com/package/playwright-fake-media)

A Playwright fixture that gives the browser a fake webcam and microphone fed
from a video file, so video-call, WebRTC and `getUserMedia` pages can be
tested with known pictures and sound.

![Terminal animation of playwright-fake-media running](https://raw.githubusercontent.com/stavares843/playwright-fake-media/main/docs/playwright-fake-media.gif)

Chromium can read its fake camera from a `.y4m` file and its fake microphone
from a `.wav` file. This package turns any file ffmpeg can read (MP4, MOV,
WebM, ...) into those two files once, caches them by content hash, and adds the
launch flags. Without ffmpeg, or without a file, it generates a solid-colour
test pattern and a sine tone instead, so tests still run.

```js
import { test, expect } from 'playwright-fake-media/playwright';

test.use({ fakeMedia: { file: 'test/media/alice.mp4' } });

test('the preview shows the camera', async ({ page }) => {
  await page.goto('/call');
  await page.getByRole('button', { name: 'Join' }).click();
  await expect(page.locator('video#preview')).toHaveJSProperty('paused', false);
});
```

## Install

```sh
npm install --save-dev playwright-fake-media
```

`@playwright/test` is a peer dependency. Node 20 or later. ffmpeg is optional:
install it from your package manager (`apt-get install ffmpeg`,
`brew install ffmpeg`) to use your own clips, or set `FFMPEG_PATH`.

## Usage

### One clip for the whole file

`fakeMedia` is a worker option: set it at the top of a spec file, in a project's
`use`, or in the config. Playwright does not allow worker options inside a
`describe` group, because they need a new browser.

```js
// playwright.config.js
export default defineConfig({
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], fakeMedia: { file: 'test/media/talking-head.mp4' } } },
  ],
});
```

```js
// a spec that wants a known colour and tone instead of a clip
import { test } from 'playwright-fake-media/playwright';

test.use({ fakeMedia: { pattern: { color: '#c03020', tone: 440 } } });
```

Your own `launchOptions` (in the config or with `test.use`) are kept; the fake
media flags are added to their `args`.

### Several users in one test

Chromium reads the fake capture files from command-line flags, so they are set
per browser process: every context and page in one browser shows the same
clip. To give each call participant their own clip, launch a browser per
participant with `launchFakeMediaUser`. Each one gets the test's context options
(`baseURL`, viewport, ...) and is closed when the test ends.

```js
import { test, expect } from 'playwright-fake-media/playwright';

test('two people join the same room', async ({ launchFakeMediaUser }) => {
  const alice = await launchFakeMediaUser({ file: 'test/media/alice.mp4' });
  const bob = await launchFakeMediaUser({ file: 'test/media/bob.mp4' }, { viewport: { width: 390, height: 844 } });

  await alice.page.goto('/room/42');
  await bob.page.goto('/room/42');
  await expect(alice.page.locator('.remote-video')).toHaveCount(1);
});
```

The worker's own `page` keeps the clip from `fakeMedia`, so one participant can
use `page` and the others `launchFakeMediaUser`.

### Without the fixture

The helpers in the root entry point build launch options for any runner:

```js
import { chromium } from 'playwright';
import { fakeMediaLaunchOptions } from 'playwright-fake-media';

const browser = await chromium.launch(await fakeMediaLaunchOptions('chromium', { file: 'clip.mp4' }, { headless: true }));
```

or step by step:

```js
import { prepareMedia, chromiumArgs } from 'playwright-fake-media';

const media = await prepareMedia({ file: 'clip.mp4', duration: 5 });
// media.video -> .../3f1c....y4m, media.audio -> .../3f1c....wav
const browser = await chromium.launch({ args: chromiumArgs(media) });
```

## API

### `test` (from `playwright-fake-media/playwright`)

Playwright's `test` extended with:

| Fixture | Scope | What it is |
| --- | --- | --- |
| `fakeMedia` | worker option | `FakeMediaOptions` for the worker's browser. Default `{}`: the generated pattern. |
| `fakeMediaFiles` | worker | The `PreparedMedia` behind the worker's browser, or `null` outside Chromium. |
| `launchFakeMediaUser(media?, contextOptions?)` | test | Launches a separate browser with its own clip; returns `{ browser, context, page, media }`. |

`expect` is re-exported. The fixture replaces the built-in `browser` fixture so
it can add the flags; `connectOptions` (a remote browser) is rejected, since a
remote browser cannot read the local files.

### `FakeMediaOptions`

| Option | Default | |
| --- | --- | --- |
| `file` | none | A file ffmpeg can read, relative to the working directory. Leave out for the generated pattern. |
| `width` | 640 | Output width. A file is never upscaled; its aspect ratio is kept unless `height` is also set, and then the box they give shrinks to fit the file. |
| `height` | from the width | Output height. The pattern defaults to 4:3. Width and height must be even. |
| `fps` | 15 | Whole frames per second, 1 to 120. |
| `duration` | 10 (file), 2 (pattern) | Seconds of the file to keep. The browser loops it. |
| `audio` | `true` | `false` writes no WAV and leaves the microphone to Chromium's built-in fake. |
| `pattern` | `{ color: '#2060c0', tone: 440 }` | The generated clip: `color` as `#rrggbb` or `[r, g, b]`, `tone` in Hz (0 for silence). Also used when ffmpeg is missing. |
| `cacheDir` | see below | Where converted files go. |
| `ffmpegPath` | `$FFMPEG_PATH` or `ffmpeg` | The ffmpeg binary. |
| `requireFfmpeg` | `false` | Throw instead of falling back to the pattern when a file is given and ffmpeg is missing. |

A clip without an audio track gives a silent microphone. A file that does not
exist, or that ffmpeg cannot read, is an error rather than a fallback.

### `prepareMedia(options?): Promise<PreparedMedia>`

Converts or generates the files and returns
`{ video, audio, source: 'file' | 'pattern', cached, fallbackReason? }`.
`audio` is `null` with `audio: false`. `fallbackReason` is set when a file was
given but the pattern was used, and a `PlaywrightFakeMediaWarning` is emitted.

The cache key is the SHA-256 of the file's bytes plus the conversion options,
so a renamed or copied clip is not converted again, and an edited one is. A
cached conversion is used even when ffmpeg is not installed. The cache
directory is `$PLAYWRIGHT_FAKE_MEDIA_CACHE`, else
`node_modules/.cache/playwright-fake-media`, else the OS temp directory. Files
are written under a temporary name and renamed, so parallel workers can prepare
the same clip safely.

### Launch helpers

- `chromiumArgs(media?)`: `--use-fake-device-for-media-stream`,
  `--use-fake-ui-for-media-stream` and, with `media`,
  `--use-file-for-fake-video-capture=<y4m>` and
  `--use-file-for-fake-audio-capture=<wav>`.
- `firefoxPrefs()`: `media.navigator.streams.fake` and
  `media.navigator.permission.disabled`, both `true`.
- `withFakeMedia(browserName, media, base?)`: a copy of `base` with the flags or
  prefs added. Fake media flags already in `base.args` are replaced, other args
  kept. WebKit gets `base` back unchanged.
- `fakeMediaLaunchOptions(browserName, options?, base?)`: `prepareMedia` and
  `withFakeMedia` in one call.
- `hasFfmpeg(path?)`, `defaultCacheDir()`, and the writers behind the pattern:
  `writePatternY4m`, `writeToneWav`.

## Limits

- **Firefox cannot play a custom file.** With `media.navigator.streams.fake`
  it shows its own generated video and plays a sine tone.
  Its fake source reads no file path, and its loopback prefs
  (`media.video_loopback_dev`, `media.audio_loopback_dev`) name operating
  system devices such as a Linux v4l2loopback camera, not files. So in Firefox
  `file` and `pattern` are ignored, `fakeMediaFiles` is `null`, and a warning is
  emitted when a file was asked for. The prefs grant access without a prompt, so
  tests that only need some camera and microphone still work. This comes from
  reading Firefox's source.
- **Linux CI runners and sound servers pull in opposite directions.** Firefox's
  `getUserMedia` never settles without a sound server, so start PulseAudio
  (`sudo apt-get install -y pulseaudio && pulseaudio --start`) before Firefox
  tests; its generated tone can still read as silence there. Chromium's
  file-fed microphone goes silent once PulseAudio runs, so run Chromium tests
  before starting it, as this repo's CI does.
- **WebKit** is not configured by this package.
- **One clip per browser process in Chromium.** Contexts cannot have different
  clips; use `launchFakeMediaUser`, which costs a browser launch per
  participant.
- **Y4M is uncompressed.** 640x360 at 15 fps is about 5 MB per second, so the
  default 10 seconds of a file is about 52 MB on disk. Lower `width`, `fps` or
  `duration` for long clips. Delete the cache directory to reclaim the space.
- **Audio and video loop separately.** Chromium loops each file on its own, so
  lip sync drifts if their lengths differ, and there is a jump at the loop
  point.
- **Colours are approximate.** Frames go through YUV 4:2:0 and back; expect a
  few units of difference per channel and blurred edges between colours.
- Remote browsers (`connectOptions`) are not supported.

## Development

```sh
npm install
npx playwright install chromium
npm test
```

The tests launch Chromium on a local page that calls `getUserMedia`, then read
a canvas pixel of the video and the peak frequency of an `AnalyserNode` to
check the clip's colour and tone arrive. The conversion tests create their
clips with ffmpeg and are skipped without it. A `firefox` project runs when
Playwright's Firefox is installed.

## Related tools

- [playwright-cross-tab](https://github.com/stavares843/playwright-cross-tab): act in one tab, check the other tabs update
- [inbox-otp](https://github.com/stavares843/inbox-otp): wait for the sign-in email and pull out the code or link
- [cookie-consent-check](https://github.com/stavares843/cookie-consent-check): prove nothing tracks before consent is given
- [layout-guards](https://github.com/stavares843/layout-guards): catch broken mobile and responsive layouts

## License

MIT
