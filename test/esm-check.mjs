import { prepareMedia, chromiumArgs } from 'playwright-fake-media';
import { test, withFakeMedia } from 'playwright-fake-media/playwright';

console.log([typeof prepareMedia, typeof chromiumArgs, typeof test.extend, typeof withFakeMedia].join(','));
