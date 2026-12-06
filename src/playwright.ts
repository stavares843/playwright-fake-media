import { test as base, expect, type Browser, type BrowserContext, type BrowserContextOptions, type Page } from '@playwright/test';
import { prepareMedia, type FakeMediaOptions, type PreparedMedia } from './media';
import { withFakeMedia } from './launch';

export interface FakeMediaUser {
  browser: Browser;
  context: BrowserContext;
  page: Page;
  /** The files behind this user's camera and microphone; null outside Chromium. */
  media: PreparedMedia | null;
}

export type LaunchFakeMediaUser = (media?: FakeMediaOptions, contextOptions?: BrowserContextOptions) => Promise<FakeMediaUser>;

export interface FakeMediaWorkerFixtures {
  /** What the worker's browser gets as camera and microphone. Set it with `test.use`. */
  fakeMedia: FakeMediaOptions;
  /** The prepared files behind the worker's browser; null outside Chromium. */
  fakeMediaFiles: PreparedMedia | null;
}

export interface FakeMediaTestFixtures {
  /** Launches a separate browser with its own clip, for tests with several call participants. */
  launchFakeMediaUser: LaunchFakeMediaUser;
}

export const test = base.extend<FakeMediaTestFixtures, FakeMediaWorkerFixtures>({
  fakeMedia: [{}, { scope: 'worker', option: true }],

  fakeMediaFiles: [
    async ({ fakeMedia, browserName }, use) => {
      await use(browserName === 'chromium' ? await prepareMedia(fakeMedia) : null);
    },
    { scope: 'worker' },
  ],

  // Replaces the built-in launch so `launchOptions` stays a plain option that test.use can set.
  browser: [
    async ({ playwright, browserName, launchOptions, connectOptions, fakeMediaFiles }, use) => {
      if (connectOptions) {
        throw new Error('playwright-fake-media: a remote browser (connectOptions) cannot read the local media files');
      }
      const browser = await playwright[browserName].launch(withFakeMedia(browserName, fakeMediaFiles, launchOptions));
      await use(browser);
      await browser.close();
    },
    { scope: 'worker', timeout: 0 },
  ],

  launchFakeMediaUser: async ({ browserName, playwright, launchOptions, contextOptions, baseURL }, use) => {
    const browsers: Browser[] = [];
    await use(async (media = {}, extra = {}) => {
      const prepared = browserName === 'chromium' ? await prepareMedia(media) : null;
      const browser = await playwright[browserName].launch(withFakeMedia(browserName, prepared, launchOptions));
      browsers.push(browser);
      const context = await browser.newContext({ ...contextOptions, baseURL, ...extra });
      const page = await context.newPage();
      return { browser, context, page, media: prepared };
    });
    await Promise.all(browsers.map((b) => b.close()));
  },
});

export { expect };
export { prepareMedia, hasFfmpeg, defaultCacheDir } from './media';
export type { FakeMediaOptions, PatternOptions, PreparedMedia } from './media';
export { chromiumArgs, firefoxPrefs, withFakeMedia, fakeMediaLaunchOptions } from './launch';
